const secrets =
  /sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|[Bb][Ee][Aa][Rr][Ee][Rr]\s+[A-Za-z0-9_~+/=-]{20,}/;
export function isSecret(text: string, protectJwt = true) {
  return (
    secrets.test(text) || (protectJwt && /eyJ[\w-]+\.[\w-]+\.[\w-]+/.test(text))
  );
}
