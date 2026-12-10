/** Sending the table link: the phone's share sheet first, then the clipboard, then a note to copy from. */
import { note } from './store';

export type InviteResult = 'shared' | 'copied' | 'shown' | 'cancelled';

const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export const inviteUrl = (code: string) => `${location.origin}/r/${code}`;

/** Never fails silently: if neither sharing nor copying works, the link is pinned up to copy by hand. */
export async function invite(code: string, preferShare = touch): Promise<InviteResult> {
  const url = inviteUrl(code);
  if (preferShare && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'bridgeee', text: `Come play bridge with me! Table ${code}:`, url });
      return 'shared';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled';
      // otherwise fall through to copying
    }
  }
  if (await copyText(url)) return 'copied';
  note(`Invite link: ${url}`, 'link', 15000);
  return 'shown';
}

async function copyText(text: string): Promise<boolean> {
  // the async clipboard only exists on https and localhost
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* try the old way */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
