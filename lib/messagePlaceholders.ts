// [Όνομα], [Επίθετο] and [Όνομα χρήστη] (the full name) in a message, in any case and with or without accents.
const PLACEHOLDER = /\[([^\]]{1,40})\]/g;

const normalize = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The customer is stored as one name: the first word is the first name, the rest the last name */
export function splitName(full: string) {
  const words = full.trim().split(/\s+/).filter(Boolean);
  return { first: words[0] || '', last: words.slice(1).join(' '), full: words.join(' ') };
}

/** The message text for one guest; `escape` is for HTML (the name must not be able to add tags) */
export function fillPlaceholders(template: string, fullName: string, escape: boolean) {
  const { first, last, full } = splitName(fullName);
  const values: Record<string, string> = { 'ονομα': first, 'επιθετο': last, 'ονομα χρηστη': full };
  return template.replace(PLACEHOLDER, (all, inner) => {
    const value = values[normalize(inner)];
    if (value === undefined) return all;
    return escape ? escapeHtml(value) : value;
  });
}
