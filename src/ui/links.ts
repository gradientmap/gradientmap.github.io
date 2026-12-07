/**
 * Copy link and opening links (privacy rule 4). The link holds the design's settings after the `#`, which
 * browsers never send to a server; see src/core/link.ts for the format.
 */
import { useEffect } from 'react';
import { DesignFormatError, type Design, type DesignFormat } from '../core/design.ts';
import { designToHash, hashToDesign, isDesignHash, LinkError } from '../core/link.ts';
import type { SettingValues } from '../core/settings.ts';
import { notify } from './toast.tsx';

/** The full address for a design: this page with the design after the `#`. */
export async function designLink(design: Design): Promise<string> {
  return `${location.origin}${location.pathname}#${await designToHash(design)}`;
}

/**
 * Copies the link to the clipboard. Returns false when the browser does not allow it (the clipboard needs
 * a secure address, so a phone on the dev server's network address cannot copy); then show the link to
 * copy by hand.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard || !window.isSecureContext) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Opens a design link: when the page opens with one, and when one is pasted into the address bar of an
 * open page. The design opens as one undo step (Undo brings back the design that was there), then the
 * address is cleaned so a reload does not open it again.
 */
export function useDesignLinks<V extends SettingValues, Data>(
  format: DesignFormat<V, Data>,
  open: (design: Design<V, Data>) => void,
  ready: boolean,
) {
  useEffect(() => {
    if (!ready) return;
    const read = async () => {
      const hash = location.hash;
      if (!isDesignHash(hash)) return;
      history.replaceState(null, '', location.pathname + location.search);
      try {
        open(await hashToDesign(hash, format));
        notify('Opened the design from the link. Undo brings back the one you had.');
      } catch (error) {
        if (error instanceof LinkError || error instanceof DesignFormatError) notify(error.message);
        else notify('This link could not be opened.');
      }
    };
    void read();
    const onHash = () => void read();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
    // `open` and `format` are the tool's constant functions.
  }, [ready]);
}
