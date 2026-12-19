const ROLE_KEYWORDS = /\b(engineer|developer|scientist|analyst|designer|manager|architect|consultant|specialist|recruiter|intern|tester|qa|devops|administrator|lead|director|technician|marketer|accountant|writer|researcher|sales|support)\b/i;

const cleanRole = (value) => String(value || '')
  .replace(/[\u00a0\s]+/g, ' ')
  .replace(/^[\s,.:;|\-–—]+|[\s,.:;|\-–—]+$/g, '')
  .replace(/\s+(?:at|for|in|to join|with)\s+[\w&., -]{2,}$/i, '')
  .replace(/\s*[-–—|]\s*(?:remote|hybrid|on[- ]site|full[- ]time|part[- ]time|urgent|apply).*/i, '')
  .replace(/\s+/g, ' ')
  .trim();

const isRole = (value) => {
  const role = cleanRole(value);
  return role.length >= 3
    && role.length <= 100
    && ROLE_KEYWORDS.test(role)
    && !/^(?:role|roles|position|positions|opportunity|opportunities|talent)$/i.test(role);
};

const ROLE_PATTERNS = [
  /(?:we(?:'re| are)?\s+)?hiring\s*(?:for\s*)?(?:[-:|]\s*)?(?:an?\s+|the\s+)?([a-z][a-z0-9/&+().#+\-–—| ]{2,100}?)(?=\s+(?:at|for|in|to join|with)\b|\s*[-–—|]|[.,:;!?]|$)/i,
  /(?:looking\s+to\s+hire|looking\s+for|seeking|searching\s+for|recruiting\s+for|opening\s+for|opportunity\s+for)\s+(?:an?\s+|the\s+)?([a-z][a-z0-9/&+().#+\-–—| ]{2,100}?)(?=\s+(?:at|for|in|to join|with)\b|\s*[-–—|]|[.,:;!?]|$)/i,
  /(?:role|position|job\s+title)\s*(?:is|:|-|–|—)?\s*(?:an?\s+|the\s+)?([a-z][a-z0-9/&+().#+\-–—| ]{2,100}?)(?=\s+(?:at|for|in|to join|with)\b|\s*[-–—|]|[.,:;!?]|$)/i,
  /(?:^|\n)\s*([a-z][a-z0-9/&+().#+\- ]{2,100}\b(?:engineer|developer|scientist|analyst|designer|manager|architect|tester|intern|specialist|consultant|administrator|lead|director)[a-z0-9/&+().#+\- ]*)(?=\s*[-–—|:]|\s*$)/im,
];

export const extractRoleFromPost = (post, searchedRole = '') => {
  const text = String(post?.['Post Text'] || post?.post_text || post?.text || '').replace(/\s+/g, ' ').trim();
  for (const pattern of ROLE_PATTERNS) {
    const match = text.match(pattern);
    if (isRole(match?.[1])) return cleanRole(match[1]);
  }

  const structuredRole = post?.Role || post?.role || post?.['Job Title'] || post?.job_title;
  if (isRole(structuredRole)) return cleanRole(structuredRole);

  return cleanRole(searchedRole) || 'Role not detected';
};
