import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Briefcase,
  Download,
  ExternalLink,
  FileText,
  Globe2,
  Loader2,
  LogOut,
  Mail,
  Moon,
  Play,
  RefreshCw,
  ScanSearch,
  Send,
  Sparkles,
  Square,
  Sun,
  Trash2,
  UserRound,
} from 'lucide-react';
import { linkedinAPI } from '../services/api';
import { useAuthStore, useThemeStore } from '../stores/useStore';
import { extractEmailAddresses } from '../emailUtils';
import { extractRoleFromPost } from '../roleUtils';

const AQZO_URL = 'https://www.aqzo.in';

const identityKey = (post) => {
  const link = String(post?.['Post Link'] || post?.post_link || '').trim().toLowerCase();
  if (link && !['n/a', 'na', 'unknown', '-'].includes(link)) return `link:${link}`;

  const email = String(post?.Email || post?.email || '').trim().toLowerCase();
  const text = String(post?.['Post Text'] || post?.post_text || post?.text || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const author = String(post?.Author || post?.author || '').trim().toLowerCase();
  const date = String(post?.Date || post?.date || '').trim().toLowerCase();
  return `content:${email}|${author}|${date}|${text}`;
};

const mergePosts = (existing = [], incoming = []) => {
  const merged = [];
  const seen = new Set();
  [...existing, ...incoming].forEach((post) => {
    const key = identityKey(post);
    if (!key || seen.has(key)) return;
    seen.add(key);
    merged.push(post);
  });
  return merged;
};

const ROLE_PATTERNS = [
  /(?:we(?:'re| are)?\s+)?hiring\s*(?:for\s+)?[-:]?\s*(?:an?\s+|the\s+)?([a-z][a-z0-9/&+().# -]{2,80}?)(?=\s+(?:at|for|in|to join|with)\b|[.,:;!?]|$)/i,
  /(?:looking\s+to\s+hire|looking\s+for|seeking|searching\s+for|recruiting\s+for|opening\s+for|opportunity\s+for)\s+(?:an?\s+|the\s+)?([a-z][a-z0-9/&+().# -]{2,80}?)(?=\s+(?:at|for|in|to join|with)\b|[.,:;!?]|$)/i,
  /(?:role|position|job\s+title)\s*(?:is|:|-)?\s*(?:an?\s+|the\s+)?([a-z][a-z0-9/&+().# -]{2,80}?)(?=\s+(?:at|for|in|to join|with)\b|[.,:;!?]|$)/i,
];

const cleanRole = (value) => String(value || '')
  .replace(/^[\s,.:;–—-]+|[\s,.:;–—-]+$/g, '')
  .replace(/\s+/g, ' ')
  .trim();

const extractRole = (post, searchedRole = '') => {
  const requestedRole = cleanRole(searchedRole);
  const text = String(post?.['Post Text'] || post?.post_text || post?.text || '');
  for (const pattern of ROLE_PATTERNS) {
    const match = text.match(pattern);
    const roleValue = cleanRole(match?.[1]);
    if (roleValue && roleValue.length <= 80 && !/^(?:roles?|positions?|opportunities?|talent)$/i.test(roleValue)) return roleValue;
  }
  return extractRoleFromPost(post, requestedRole);
};

const getRecruiterEmail = (post) => {
  const structuredEmail = post?.Email || post?.email;
  const structuredEmails = extractEmailAddresses(structuredEmail);
  if (structuredEmails.length) return structuredEmails.join(', ');
  const text = String(post?.['Post Text'] || post?.post_text || post?.text || '');
  return extractEmailAddresses(text).join(', ') || 'Recruiter email not found';
};

const hasRecruiterEmail = (post) => extractEmailAddresses(post?.Email || post?.email).length > 0;

const normalizeCollectedPost = (post, searchedRole = '') => {
  const emails = [
    ...extractEmailAddresses(post?.Email || post?.email),
    ...extractEmailAddresses(post?.['Post Text'] || post?.post_text || post?.text),
  ];
  return {
    ...post,
    Email: [...new Set(emails)].join(', '),
    Role: extractRole(post, searchedRole),
  };
};

const toCsvText = (posts) => {
  const headers = ['Author', 'Post Text', 'Post Link', 'Email', 'Date', 'Company', 'Role', 'Job Links'];
  const rows = posts.map((post) => headers.map((header) => {
    const rawValue = header === 'Email'
      ? extractEmailAddresses(post?.[header] || post?.email).join(', ')
      : header === 'Job Links'
        ? (Array.isArray(post?.[header]) ? post[header].map((item) => item.url || item).join(' | ') : post?.[header])
      : post?.[header];
    const value = String(rawValue || '').replace(/"/g, '""');
    return `"${value}"`;
  }).join(','));
  return [headers.join(','), ...rows].join('\n');
};

const toCsvFile = (posts) => new File([toCsvText(posts)], 'aqzo-linkedin-crawl.csv', { type: 'text/csv' });

const downloadCsv = (posts) => {
  const objectUrl = URL.createObjectURL(new Blob([toCsvText(posts)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = 'aqzo-linkedin-crawl.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
};

const reloadTabAndRetry = (tabId, message, resolve, reject) => {
  let finished = false;
  const cleanup = () => {
    chrome.tabs.onUpdated.removeListener(listener);
    window.clearTimeout(timeout);
  };
  const retry = () => {
    if (finished) return;
    finished = true;
    cleanup();
    window.setTimeout(() => sendToActiveLinkedInTab(message, { retried: true }).then(resolve).catch(reject), 350);
  };
  const listener = (updatedTabId, changeInfo) => {
    if (updatedTabId === tabId && changeInfo.status === 'complete') retry();
  };
  const timeout = window.setTimeout(() => {
    if (!finished) {
      finished = true;
      cleanup();
      reject(new Error('LinkedIn did not finish loading. Please open the page and try again.'));
    }
  }, 12000);
  chrome.tabs.onUpdated.addListener(listener);
  chrome.tabs.reload(tabId, {}, () => {
    if (chrome.runtime.lastError && !finished) {
      finished = true;
      cleanup();
      reject(new Error('Could not reload LinkedIn. Please open the page and try again.'));
    }
  });
};

const sendToActiveLinkedInTab = (message, options = {}) => new Promise((resolve, reject) => {
  if (!window.chrome?.tabs) {
    reject(new Error('Chrome tab access is unavailable.'));
    return;
  }
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs?.[0];
    if (!tab?.id || !tab.url?.includes('linkedin.com') || (options.jobsPage && !tab.url.includes('linkedin.com/jobs'))) {
      reject(new Error('Open a LinkedIn feed or search page before crawling.'));
      return;
    }
    chrome.tabs.sendMessage(tab.id, message, (response) => {
      const runtimeError = chrome.runtime.lastError;
      if (runtimeError) {
        const retryable = ['resetData', 'startScraping', 'resetJobData', 'startJobScraping'].includes(message.action);
        if (retryable && !options.retried) {
          reloadTabAndRetry(tab.id, message, resolve, reject);
        } else {
          reject(new Error('LinkedIn was reloaded and the crawl data is no longer available. Start the crawl again.'));
        }
        return;
      }
      resolve(response);
    });
  });
});

function ActionButton({ children, icon: Icon, variant = 'primary', disabled, onClick, type = 'button' }) {
  const styles = {
    primary: 'bg-[#183b67] text-white hover:bg-[#102e54] shadow-[0_10px_20px_-14px_rgba(24,59,103,.8)]',
    accent: 'bg-[#3d776b] text-white hover:bg-[#2f6157] shadow-[0_10px_20px_-14px_rgba(61,119,107,.8)]',
    soft: 'border border-[#d9e2eb] bg-white text-[#183b67] hover:bg-[#f5f8fb] dark:border-[#34465c] dark:bg-[#172639] dark:text-[#c2dcf2] dark:hover:bg-[#20334a]',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
  };
  return (
    <button type={type} disabled={disabled} onClick={onClick} className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]}`}>
      {Icon && <Icon className={`h-4 w-4 ${Icon === Loader2 ? 'animate-spin' : ''}`} />}
      {children}
    </button>
  );
}

export default function ExtensionHome() {
  const { user, fetchUser, isAuthenticated, logout, isAdmin } = useAuthStore();
  const { theme, toggleTheme } = useThemeStore();
  const [role, setRole] = useState('');
  const [scrollSpeed, setScrollSpeed] = useState(5);
  const [isCrawling, setIsCrawling] = useState(false);
  const [posts, setPosts] = useState([]);
  const [preview, setPreview] = useState(null);
  const [previewTab, setPreviewTab] = useState('accepted');
  const [excludedPreviewPostKeys, setExcludedPreviewPostKeys] = useState([]);
  const [draftResult, setDraftResult] = useState(null);
  const [experienceRange, setExperienceRange] = useState('All');
  const [liveCount, setLiveCount] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [managedJobCrawling, setManagedJobCrawling] = useState(false);
  const [managedJobs, setManagedJobs] = useState([]);
  const [managedJobCount, setManagedJobCount] = useState(0);
  const [careerCompany, setCareerCompany] = useState('');
  const [careerUrl, setCareerUrl] = useState('');
  const [careerCrawling, setCareerCrawling] = useState(false);
  const [careerBatch, setCareerBatch] = useState(null);
  const [careerJobs, setCareerJobs] = useState([]);

  useEffect(() => {
    if (isAuthenticated && (!user || !user.role)) fetchUser();
  }, [fetchUser, isAuthenticated, user]);

  useEffect(() => {
    if (!window.chrome?.runtime?.onMessage) return undefined;
    const listener = (message) => {
      if (message.action === 'updateCount') {
        setLiveCount(message.count || 0);
        if (Array.isArray(message.data) && message.data.length) {
          setPosts((current) => mergePosts(
            current,
            message.data.map((post) => normalizeCollectedPost(post, role)),
          ));
        }
      }
      if (message.action === 'updateJobCount') setManagedJobCount(message.count || 0);
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [role]);

  const acceptedItems = useMemo(() => preview?.eligible_mails || [], [preview]);
  const rejectedItems = useMemo(() => preview?.excluded_posts || [], [preview]);

  const startCrawl = async () => {
    setError('');
    setNotice('');
    setPreview(null);
    setExcludedPreviewPostKeys([]);
    setPreviewTab('accepted');
    setDraftResult(null);
    try {
      await sendToActiveLinkedInTab({ action: 'resetData' });
      await sendToActiveLinkedInTab({ action: 'startScraping', speed: scrollSpeed });
      setIsCrawling(true);
      setLiveCount(0);
      setNotice(posts.length ? 'Crawling more posts. New results will be added to your existing collection.' : 'Crawling LinkedIn posts. Stop when you have enough results.');
    } catch (crawlError) {
      setError(crawlError.message);
    }
  };

  const stopCrawl = async () => {
    setBusy('crawl');
    setError('');
    try {
      await sendToActiveLinkedInTab({ action: 'stopScraping' });
      const result = await sendToActiveLinkedInTab({ action: 'getScrapedData' });
      const finalSweep = await sendToActiveLinkedInTab({ action: 'SCRAPE_LINKEDIN_POSTS' });
      const scrapedPosts = mergePosts(result?.data || [], finalSweep?.data || []);
      const nextPosts = scrapedPosts.map((post) => normalizeCollectedPost(post, role));
      const mergedPosts = mergePosts(posts, nextPosts);
      setPosts(mergedPosts);
      const emailPostCount = mergedPosts.filter(hasRecruiterEmail).length;
      setLiveCount(emailPostCount);
      setIsCrawling(false);
      setNotice(nextPosts.length ? `${nextPosts.length} new posts added. ${emailPostCount} total posts with emails are ready for preview.` : (posts.length ? 'No new posts were found. Your previous collection is still available.' : 'No posts were found. Try a LinkedIn page with visible hiring posts.'));
      if (nextPosts.length) {
        // Job-link persistence is intentionally fire-and-forget. Preview must
        // become available as soon as posts are collected; the admin catalogue
        // sync must never hold the crawl UI or preview behind a network call.
        linkedinAPI.ingestJobs(nextPosts, role.trim()).catch((jobError) => {
          console.warn('[Aqzo] Background job-link sync failed:', jobError?.message || jobError);
        });
      }
      await sendToActiveLinkedInTab({ action: 'resetData' });
    } catch (crawlError) {
      setError(crawlError.message);
      setIsCrawling(false);
    } finally {
      setBusy('');
    }
  };

  const refreshActivity = () => {
    setError('');
    setNotice('');
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs?.[0];
      if (!tab?.id || !tab.url?.includes('linkedin.com')) {
        setError('Open a LinkedIn search page before refreshing activity.');
        return;
      }
      setPreview(null);
      setExcludedPreviewPostKeys([]);
      setPreviewTab('accepted');
      setDraftResult(null);
      setLiveCount(0);
      setIsCrawling(false);
      chrome.tabs.reload(tab.id);
      setNotice('LinkedIn activity refreshed. Start a new crawl when the page is ready.');
    });
  };

  const discardCollectedPosts = async () => {
    setError('');
    try {
      if (isCrawling) await sendToActiveLinkedInTab({ action: 'stopScraping' });
      await sendToActiveLinkedInTab({ action: 'resetData' });
    } catch {
      // The local state is still cleared if the LinkedIn tab is unavailable.
    }
    setIsCrawling(false);
    setPosts([]);
    setPreview(null);
    setExcludedPreviewPostKeys([]);
    setPreviewTab('accepted');
    setDraftResult(null);
    setLiveCount(0);
    setNotice('Collected posts discarded.');
  };

  const createPreview = async () => {
    let previewPosts = posts;
    setBusy('preview');
    setError('');
    setNotice('');
    try {
      // The live counter comes from the content script, while `posts` is only
      // committed after Stop & use posts. Let Preview finalize an active crawl
      // so the button cannot stay disabled while collected posts are visible.
      if (isCrawling) {
        await sendToActiveLinkedInTab({ action: 'stopScraping' });
        const result = await sendToActiveLinkedInTab({ action: 'getScrapedData' });
        const finalSweep = await sendToActiveLinkedInTab({ action: 'SCRAPE_LINKEDIN_POSTS' });
        const scrapedPosts = mergePosts(result?.data || [], finalSweep?.data || []);
        const nextPosts = scrapedPosts.map((post) => normalizeCollectedPost(post, role));
        previewPosts = mergePosts(posts, nextPosts);
        setPosts(previewPosts);
        setLiveCount(previewPosts.filter(hasRecruiterEmail).length);
        setIsCrawling(false);
        await sendToActiveLinkedInTab({ action: 'resetData' });
      }
      if (!previewPosts.length) {
        setError('No collected posts are ready. Crawl LinkedIn first, then try Preview again.');
        return;
      }
      const analysisResponse = await linkedinAPI.analyzePosts(toCsvFile(previewPosts));
      const previewOptions = role.trim()
        ? { experience_range: experienceRange, selected_roles: [role.trim()] }
        : { experience_range: experienceRange };
      const response = await linkedinAPI.previewDrafts(previewOptions);
      setPreview({
        ...(response.data || {}),
        job_links: response.data?.job_links || analysisResponse.data?.job_links || [],
        job_sync: response.data?.job_sync || analysisResponse.data?.job_sync,
        job_sync_error: response.data?.job_sync_error || analysisResponse.data?.job_sync_error,
      });
      setPreviewTab('accepted');
      setExcludedPreviewPostKeys([]);
      setNotice(`${response.data?.eligible_mails?.length || 0} accepted, ${response.data?.excluded_posts?.length || 0} rejected after email and role checks.`);
    } catch (requestError) {
      const status = requestError.response?.status ? ` (${requestError.response.status})` : '';
      setError(`${requestError.response?.data?.detail || requestError.message || 'Could not prepare the preview.'}${status}`);
    } finally {
      setBusy('');
    }
  };

  const generateDrafts = async () => {
    if (!preview) return setError('Preview the crawled posts first.');
    setBusy('draft');
    setError('');
    setNotice('');
    try {
      const response = await linkedinAPI.generateDrafts({
        experience_range: experienceRange,
        ...(role.trim() ? { selected_roles: [role.trim()] } : {}),
        excluded_post_keys: excludedPreviewPostKeys,
      });
      setDraftResult(response.data || {});
      setNotice('Drafts are ready. Review and send them from Aqzo.');
    } catch (requestError) {
      const status = requestError.response?.status ? ` (${requestError.response.status})` : '';
      setError(`${requestError.response?.data?.detail || requestError.message || 'Could not generate drafts.'}${status}`);
    } finally {
      setBusy('');
    }
  };

  const discardPreviewPost = (post) => {
    const key = identityKey(post);
    setExcludedPreviewPostKeys((current) => current.includes(key) ? current : [...current, key]);
    setPreview((current) => {
      if (!current) return current;
      return {
        ...current,
        eligible_mails: (current.eligible_mails || []).filter((item) => identityKey(item) !== key),
        excluded_posts: [
          ...(current.excluded_posts || []),
          { ...post, excluded_reason: 'Removed by you from the preview.' },
        ],
      };
    });
  };

  const openAqzo = (path) => {
    // The production host currently serves the SPA reliably at `/`, while a
    // direct deep-link can be answered by the host with HTTP 404. Open the
    // app shell first, then let React Router move to the requested page.
    const moveInsideAqzo = (tabId) => {
      window.setTimeout(() => {
        chrome.scripting.executeScript({
          target: { tabId },
          args: [path],
          func: (targetPath) => {
            if (window.location.pathname !== targetPath) {
              window.history.pushState({}, '', targetPath);
              window.dispatchEvent(new PopStateEvent('popstate'));
            }
          },
        }).catch(() => {
          // The app shell is still useful if a browser policy blocks injection.
        });
      }, 250);
    };

    const listener = (tabId, changeInfo) => {
      if (changeInfo.status !== 'complete') return;
      chrome.tabs.onUpdated.removeListener(listener);
      moveInsideAqzo(tabId);
    };
    chrome.tabs.onUpdated.addListener(listener);
    chrome.tabs.create({ url: AQZO_URL, active: true }, (tab) => {
      if (chrome.runtime.lastError || !tab?.id) {
        chrome.tabs.onUpdated.removeListener(listener);
      }
    });
  };

  const openLinkedIn = () => {
    const searchRole = role.trim();
    if (!searchRole) {
      setError('Enter a role first to open the last-24-hours LinkedIn search.');
      return;
    }
    const query = encodeURIComponent(searchRole);
    const url = `https://www.linkedin.com/search/results/content/?keywords=${query}&origin=FACETED_SEARCH&datePosted=%5B%22past-24h%22%5D`;
    chrome.tabs.create({ url, active: true });
  };

  const openLinkedInJobs = () => {
    const query = role.trim() ? `?keywords=${encodeURIComponent(role.trim())}&f_TPR=r86400` : '?f_TPR=r86400';
    chrome.tabs.create({ url: `https://www.linkedin.com/jobs/search/${query}`, active: true });
  };

  const startManagedJobCrawl = async () => {
    if (!isAdmin()) return setError('Only Aqzo admins can use Manage Jobs.');
    setError('');
    setNotice('');
    try {
      await sendToActiveLinkedInTab({ action: 'resetJobData' }, { jobsPage: true });
      await sendToActiveLinkedInTab({ action: 'startJobScraping', speed: scrollSpeed }, { jobsPage: true });
      setManagedJobs([]);
      setManagedJobCount(0);
      setManagedJobCrawling(true);
      setNotice('Crawling visible LinkedIn Jobs results. Stop when you have enough jobs.');
    } catch (crawlError) {
      setError(crawlError.message);
    }
  };

  const stopManagedJobCrawl = async () => {
    setBusy('managed-jobs');
    setError('');
    try {
      await sendToActiveLinkedInTab({ action: 'stopJobScraping' }, { jobsPage: true });
      const result = await sendToActiveLinkedInTab({ action: 'getJobScrapedData' }, { jobsPage: true });
      const jobs = result?.data || [];
      setManagedJobs(jobs);
      setManagedJobCount(jobs.length);
      setManagedJobCrawling(false);
      if (jobs.length) {
        const response = await linkedinAPI.ingestManagedJobs(jobs, role.trim());
        setNotice(`${response.data?.created || 0} new jobs saved and ${response.data?.updated || 0} existing jobs updated.`);
      } else {
        setNotice('No LinkedIn Jobs cards were found. Scroll the Jobs results and try again.');
      }
      await sendToActiveLinkedInTab({ action: 'resetJobData' }, { jobsPage: true });
    } catch (crawlError) {
      setError(crawlError.response?.data?.detail || crawlError.message);
      setManagedJobCrawling(false);
    } finally {
      setBusy('');
    }
  };

  const crawlCompanyCareerPage = async (event) => {
    event?.preventDefault();
    if (!isAdmin()) return setError('Only Aqzo admins can crawl company career pages.');
    if (!careerUrl.trim()) return setError('Enter a public career-page URL.');
    setCareerCrawling(true);
    setError('');
    setNotice('');
    try {
      const response = await linkedinAPI.crawlCareerPage({
        career_url: careerUrl.trim(),
        company_name: careerCompany.trim(),
      });
      const batch = response.data || {};
      const jobsResponse = batch.batch_id ? await linkedinAPI.careerBatchJobs(batch.batch_id) : null;
      setCareerBatch(batch);
      setCareerJobs(jobsResponse?.data?.jobs || []);
      setCareerCompany('');
      setCareerUrl('');
      setNotice(`${batch.jobs_found || 0} jobs collected. Review them below, then send the batch for review.`);
    } catch (crawlError) {
      const detail = crawlError.response?.data?.detail || crawlError.message || 'Could not crawl this career page.';
      setError(crawlError.response?.status === 404 ? 'The deployed Aqzo backend does not have the career-page crawler yet. Redeploy the latest NeuGPT-backend, then reload the extension.' : detail);
    } finally {
      setCareerCrawling(false);
    }
  };

  const discardCareerJob = async (job) => {
    if (!job?.id) return;
    setBusy(`career-job-${job.id}`);
    setError('');
    try {
      await linkedinAPI.deleteCareerJob(job.id);
      setCareerJobs((current) => current.filter((item) => item.id !== job.id));
      setCareerBatch((current) => current ? { ...current, jobs_found: Math.max(0, Number(current.jobs_found || 0) - 1) } : current);
    } catch (deleteError) {
      setError(deleteError.response?.data?.detail || deleteError.message || 'Could not remove this career job.');
    } finally {
      setBusy('');
    }
  };

  const sendCareerBatchForReview = async () => {
    if (!careerBatch?.batch_id) return;
    setBusy('career-submit');
    setError('');
    try {
      await linkedinAPI.submitCareerBatch(careerBatch.batch_id);
      setCareerBatch((current) => ({ ...current, status: 'pending' }));
      setNotice('Career jobs sent for review. Open Aqzo Jobs to accept or reject this batch.');
    } catch (submitError) {
      setError(submitError.response?.data?.detail || submitError.message || 'Could not send this batch for review.');
    } finally {
      setBusy('');
    }
  };

  return (
    <main className="min-h-screen bg-[#f4f6f9] px-4 py-4 text-[#172338] dark:bg-[#0c1522] dark:text-slate-100">
      <div className="mx-auto w-full max-w-xl space-y-4">
        <header className="flex items-start justify-between rounded-2xl border border-[#dfe6ef] bg-white p-4 shadow-sm dark:border-[#2a394b] dark:bg-[#121e2c]">
          <div className="flex min-w-0 items-center gap-3">
            <img src="/favicon.svg" alt="Aqzo" className="h-10 w-10 object-contain" />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#52769a] dark:text-[#9dc2e8]">Aqzo extension</p>
              <h1 className="truncate text-lg font-semibold tracking-tight">LinkedIn outreach</h1>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user?.email || 'Connected to your Aqzo account'}</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={toggleTheme} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" aria-label="Toggle theme">
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button type="button" onClick={logout} className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-300 dark:hover:bg-rose-500/10" aria-label="Log out">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <section className="rounded-2xl border border-[#dfe6ef] bg-white p-4 shadow-sm dark:border-[#2a394b] dark:bg-[#121e2c]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <div className="rounded-xl bg-[#edf3f8] p-2.5 text-[#183b67] dark:bg-[#1a314a] dark:text-[#b9d8f6]"><ScanSearch className="h-5 w-5" /></div>
            <div>
              <h2 className="font-semibold">1. Crawl LinkedIn</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">Open a LinkedIn feed or search page. The extension collects visible hiring posts and emails only.</p>
            </div>
          </div>
          <label className="mt-4 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Quick role search
            <input value={role} onChange={(event) => setRole(event.target.value)} placeholder="e.g. Backend Engineer" className="mt-1.5 w-full rounded-xl border border-[#d9e2eb] bg-[#fbfcfd] px-3 py-2.5 text-sm outline-none transition focus:border-[#52769a] dark:border-[#34465c] dark:bg-[#0f1a29] dark:text-white" />
            <span className="mt-1 block text-[11px] font-normal text-slate-400">LinkedIn content search · posted in the last 24 hours</span>
          </label>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ActionButton icon={ExternalLink} variant="soft" onClick={openLinkedIn}>Quick search · 24h</ActionButton>
            {!isCrawling && (
              <label className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#d9e2eb] bg-white px-3 text-xs font-semibold text-slate-600 dark:border-[#34465c] dark:bg-[#172639] dark:text-slate-300">
                Speed
                <select value={scrollSpeed} onChange={(event) => setScrollSpeed(Number(event.target.value))} className="bg-transparent text-xs font-semibold text-[#183b67] outline-none dark:text-[#c2dcf2]">
                  <option value={1}>Slow</option>
                  <option value={5}>Normal</option>
                  <option value={10}>Fast</option>
                  <option value={20}>Very fast</option>
                </select>
              </label>
            )}
            {!isCrawling ? (
              <ActionButton icon={Play} onClick={startCrawl}>Start crawl</ActionButton>
            ) : (
              <ActionButton icon={Square} variant="danger" disabled={busy === 'crawl'} onClick={stopCrawl}>{busy === 'crawl' ? 'Collecting…' : 'Stop & use posts'}</ActionButton>
            )}
            {(isCrawling || liveCount > 0) && <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{liveCount} collected</span>}
            {posts.length > 0 && <ActionButton icon={Download} variant="soft" onClick={() => downloadCsv(posts)}>Download CSV</ActionButton>}
            <ActionButton icon={RefreshCw} variant="soft" onClick={refreshActivity}>Refresh activity</ActionButton>
            {posts.length > 0 && <ActionButton icon={Trash2} variant="soft" onClick={discardCollectedPosts}>Discard</ActionButton>}
          </div>
        </section>

        {isAdmin() && (
          <section className={`rounded-2xl border p-4 shadow-sm ${careerBatch ? 'border-[#bcd8d2] bg-[#f4fbf8] dark:border-[#315b53] dark:bg-[#102622]' : 'border-[#dfe6ef] bg-white dark:border-[#2a394b] dark:bg-[#121e2c]'}`}>
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-[#edf3f8] p-2.5 text-[#183b67] dark:bg-[#1a314a] dark:text-[#b9d8f6]"><Globe2 className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#52769a] dark:text-[#9dc2e8]">Admin only</p><h2 className="font-semibold">Company career page</h2><p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">Enter a public careers URL and crawl it manually. Review the jobs here before sending the batch to Aqzo for approval.</p></div>
            </div>
            <form onSubmit={crawlCompanyCareerPage} className="mt-3 grid gap-2 sm:grid-cols-[.75fr_1.25fr_auto]">
              <input value={careerCompany} onChange={(event) => setCareerCompany(event.target.value)} placeholder="Company name" className="min-h-10 rounded-xl border border-[#d9e2eb] bg-[#fbfcfd] px-3 text-sm outline-none focus:border-[#52769a] dark:border-[#34465c] dark:bg-[#0f1a29] dark:text-white" />
              <input value={careerUrl} onChange={(event) => setCareerUrl(event.target.value)} placeholder="https://company.com/careers" type="url" required className="min-h-10 rounded-xl border border-[#d9e2eb] bg-[#fbfcfd] px-3 text-sm outline-none focus:border-[#52769a] dark:border-[#34465c] dark:bg-[#0f1a29] dark:text-white" />
              <ActionButton icon={careerCrawling ? Loader2 : Play} disabled={careerCrawling} type="submit">{careerCrawling ? 'Crawling…' : 'Crawl career page'}</ActionButton>
            </form>
            {careerBatch && <div className="mt-3 rounded-xl border border-[#cfe5dd] bg-white p-3 dark:border-[#315b53] dark:bg-[#142f2a]"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold text-slate-900 dark:text-white">{careerJobs.length} jobs collected</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{careerBatch.status === 'pending' ? 'Sent for Aqzo admin review.' : 'Review the collected jobs, then send them for review.'}</p></div>{careerBatch.status !== 'pending' && <ActionButton icon={Send} disabled={busy === 'career-submit' || careerJobs.length === 0} onClick={sendCareerBatchForReview}>{busy === 'career-submit' ? 'Sending…' : 'Send for review'}</ActionButton>}</div>{careerJobs.length > 0 && <div className="mt-3 max-h-72 space-y-2 overflow-y-auto border-t border-[#dcebe6] pt-3 dark:border-[#315b53]">{careerJobs.map((job) => <article key={job.id || job.job_url} className="rounded-xl border border-[#dcebe6] bg-[#f8fcfa] px-3 py-2.5 dark:border-[#315b53] dark:bg-[#142f2a]"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="text-sm font-semibold text-slate-900 dark:text-white">{job.job_title || 'Open role'}</p><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{job.organization_name || careerBatch.company_name || 'Organization unavailable'}{job.location ? ` · ${job.location}` : ''}</p><a href={job.job_url} target="_blank" rel="noreferrer" className="mt-1 block truncate text-xs font-semibold text-[#3974bd] hover:underline">{job.job_url}</a></div><button type="button" onClick={() => discardCareerJob(job)} disabled={busy === `career-job-${job.id}`} className="shrink-0 rounded-lg border border-rose-200 px-2 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-500/30 dark:text-rose-300"><Trash2 className="mr-1 inline h-3 w-3" />Remove</button></div></article>)}</div>}</div>}
          </section>
        )}

        {isAdmin() && (
          <section className={`rounded-2xl border p-4 shadow-sm ${managedJobs.length || managedJobCrawling ? 'border-[#cbd8e4] bg-[#f7fafc] dark:border-[#40536a] dark:bg-[#142233]' : 'border-[#dfe6ef] bg-white dark:border-[#2a394b] dark:bg-[#121e2c]'}`}>
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-[#edf3f8] p-2.5 text-[#183b67] dark:bg-[#1a314a] dark:text-[#b9d8f6]"><Briefcase className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#52769a] dark:text-[#9dc2e8]">Admin only</p><h2 className="font-semibold">Manage Jobs</h2><p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">Crawl LinkedIn Jobs and save the job title, organization, link, posted time, and description to the Aqzo jobs catalogue.</p></div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2"><ActionButton icon={ExternalLink} variant="soft" onClick={openLinkedInJobs}>Open LinkedIn Jobs</ActionButton>{!managedJobCrawling ? <ActionButton icon={Play} onClick={startManagedJobCrawl}>Start job crawl</ActionButton> : <ActionButton icon={Square} variant="danger" disabled={busy === 'managed-jobs'} onClick={stopManagedJobCrawl}>{busy === 'managed-jobs' ? 'Saving jobs…' : 'Stop & save jobs'}</ActionButton>}<span className="text-xs font-medium text-slate-500 dark:text-slate-400">{managedJobCount} collected</span></div>
            {managedJobs.length > 0 && <div className="mt-4 max-h-64 space-y-2 overflow-y-auto border-t border-[#dce5ed] pt-3 dark:border-[#34465c]">{managedJobs.map((job) => <div key={job.job_url} className="rounded-xl border border-[#dce5ed] bg-white px-3 py-2.5 dark:border-[#34465c] dark:bg-[#0f1a29]"><p className="text-sm font-semibold text-slate-900 dark:text-white">{job.job_title}</p><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{job.organization_name || 'Organization unavailable'}{job.posted_time ? ` · ${job.posted_time}` : ''}</p><a href={job.job_url} target="_blank" rel="noreferrer" className="mt-1 block truncate text-xs font-semibold text-[#3974bd] hover:underline">{job.job_url}</a></div>)}</div>}
          </section>
        )}

        <section className={`rounded-2xl border p-4 shadow-sm ${posts.length ? 'border-[#bcd8d2] bg-[#f4fbf8] dark:border-[#315b53] dark:bg-[#102622]' : 'border-[#dfe6ef] bg-white dark:border-[#2a394b] dark:bg-[#121e2c]'}`}>
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-[#e4f2ee] p-2.5 text-[#3d776b] dark:bg-[#1c3b35] dark:text-[#9bd2c3]"><FileText className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">2. Preview matches</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">Choose the experience range, then review and remove posts before drafting.</p>
              <label className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#d9e2eb] bg-white px-3 text-xs font-semibold text-slate-600 dark:border-[#34465c] dark:bg-[#0f1a29] dark:text-slate-300">
                Experience range
                <select value={experienceRange} onChange={(event) => setExperienceRange(event.target.value)} className="bg-transparent text-xs font-semibold text-[#183b67] outline-none dark:text-[#b9d8f6]" aria-label="Experience range">
                  <option value="All">All experience</option><option value="1-3">1-3 years</option><option value="3-5">3-5 years</option><option value="5-8">5-8 years</option><option value="8+">8+ years</option><option value="below 5">Below 5 years</option><option value="below 10">Below 10 years</option>
                </select>
              </label>
              {(posts.length > 0 || liveCount > 0) && <p className="mt-2 text-xs font-semibold text-[#3d776b] dark:text-[#9bd2c3]">{posts.filter(hasRecruiterEmail).length || liveCount} post{(posts.filter(hasRecruiterEmail).length || liveCount) === 1 ? '' : 's'} with emails</p>}
            </div>
              <ActionButton icon={busy === 'preview' ? Loader2 : ChevronRight} disabled={(!posts.length && liveCount === 0) || Boolean(busy)} onClick={createPreview} variant="soft">{busy === 'preview' ? 'Preparing…' : 'Preview'}</ActionButton>
          </div>
          {preview && (
            <div className="mt-4 space-y-3 border-t border-[#dcebe6] pt-4 dark:border-[#315b53]">
              <div className="flex items-center justify-between gap-3">
                <div className="flex border-b border-slate-200 dark:border-slate-700">
                  <button type="button" onClick={() => setPreviewTab('accepted')} className={`px-3 py-2 text-xs font-semibold ${previewTab === 'accepted' ? 'border-b-2 border-[#3d776b] text-[#2f6157] dark:text-[#9bd2c3]' : 'text-slate-500'}`}>Accepted posts ({acceptedItems.length})</button>
                  <button type="button" onClick={() => setPreviewTab('rejected')} className={`px-3 py-2 text-xs font-semibold ${previewTab === 'rejected' ? 'border-b-2 border-rose-600 text-rose-700 dark:text-rose-300' : 'text-slate-500'}`}>Rejected posts ({rejectedItems.length})</button>
                </div>
                <button type="button" onClick={discardCollectedPosts} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-[#142f2a] dark:text-rose-300"><Trash2 className="h-3.5 w-3.5" /> Discard preview</button>
              </div>
              <div className="max-h-[30rem] space-y-2 overflow-y-auto pr-1">
                {(previewTab === 'accepted' ? acceptedItems : rejectedItems).length === 0 && <p className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">{previewTab === 'accepted' ? 'No accepted posts.' : 'No rejected posts.'}</p>}
                {(previewTab === 'accepted' ? acceptedItems : rejectedItems).map((item, index) => {
                  const isRejected = previewTab === 'rejected';
                  return (
                    <article key={`${identityKey(item)}-${index}`} className={`rounded-xl border px-3 py-2.5 ${isRejected ? 'border-rose-200 bg-rose-50/70 dark:border-rose-500/30 dark:bg-rose-500/10' : 'border-[#dcebe6] bg-white dark:border-[#315b53] dark:bg-[#142f2a]'}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{extractRoleFromPost(item, role)}</p>
                          <p className="mt-1 break-all text-xs text-slate-600 dark:text-slate-300">{getRecruiterEmail(item)}</p>
                          {isRejected && <p className="mt-1 text-xs font-medium text-rose-700 dark:text-rose-200">{item.excluded_reason || 'Rejected by the active filters.'}</p>}
                        </div>
                        {!isRejected && <button type="button" onClick={() => discardPreviewPost(item)} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-[#142f2a] dark:text-rose-300"><Trash2 className="h-3 w-3" /> Discard</button>}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
          {posts.length > 0 && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-dashed border-[#cbd8e4] bg-white/70 px-3 py-2.5 text-xs text-slate-500 dark:border-[#40536a] dark:bg-[#0f1a29]/60 dark:text-slate-400">
              <span>If preview fails, download this CSV and upload it in the Aqzo LinkedIn tool.</span>
              <button type="button" onClick={() => downloadCsv(posts)} className="shrink-0 font-semibold text-[#183b67] hover:underline dark:text-[#b9d8f6]">Download</button>
            </div>
          )}
        </section>

        <section className={`rounded-2xl border p-4 shadow-sm ${preview ? 'border-[#c9c5e8] bg-[#f8f7ff] dark:border-[#514d7a] dark:bg-[#1b1a35]' : 'border-[#dfe6ef] bg-white dark:border-[#2a394b] dark:bg-[#121e2c]'}`}>
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-[#ebe9fa] p-2.5 text-[#5f5a9b] dark:bg-[#302d55] dark:text-[#c4c0ff]"><Sparkles className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">3. Draft outreach</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">Generate drafts using the same profile, tone, and job context from Aqzo.</p>
            </div>
            <ActionButton icon={busy === 'draft' ? Loader2 : Mail} disabled={!preview || Boolean(busy)} onClick={generateDrafts} variant="accent">{busy === 'draft' ? 'Drafting…' : 'Draft emails'}</ActionButton>
          </div>
          {draftResult && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#d9d5f0] bg-white px-3 py-3 dark:border-[#514d7a] dark:bg-[#211f3d]">
              <div className="flex min-w-0 items-center gap-2">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#3d776b]" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Drafts generated</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{draftResult.drafts_generated ?? draftResult.generated ?? 'Your'} ready for review</p>
                </div>
              </div>
              <ActionButton icon={Send} onClick={() => openAqzo('/linkedin')} variant="primary">Review &amp; send</ActionButton>
            </div>
          )}
        </section>

        {(error || notice) && <div className={`rounded-xl border px-3 py-2.5 text-xs leading-5 ${error ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200' : 'border-[#cfe4de] bg-[#eff9f5] text-[#2f6157] dark:border-[#315b53] dark:bg-[#102622] dark:text-[#9bd2c3]'}`}>{error || notice}</div>}

        <footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pb-2 text-xs text-slate-500 dark:text-slate-400">
          <button type="button" onClick={() => openAqzo('/linkedin')} className="inline-flex items-center gap-1 hover:text-[#183b67] dark:hover:text-[#b9d8f6]">Full LinkedIn workspace <ExternalLink className="h-3 w-3" /></button>
          <button type="button" onClick={() => openAqzo('/profile')} className="inline-flex items-center gap-1 hover:text-[#183b67] dark:hover:text-[#b9d8f6]">Profile &amp; settings <UserRound className="h-3 w-3" /></button>
          <button type="button" onClick={() => openAqzo('/tools/recruiter-email-directory')} className="inline-flex items-center gap-1 hover:text-[#183b67] dark:hover:text-[#b9d8f6]">Recruiter contacts <Globe2 className="h-3 w-3" /></button>
        </footer>
      </div>
    </main>
  );
}
