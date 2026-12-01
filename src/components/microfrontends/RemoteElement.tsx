import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { authStorage } from '../../lib/authStorage';
import { refreshSession } from '../../lib/api';
import { loadRemote } from '../../lib/remoteModules';

// Mounts a custom element from a micro-frontend that is deployed on its own (for example
// delivery-service's /mfe/delivery/remote.js). The shell loads the remote module once, creates
// the element, and hands it the API origin and a token provider. The element reports a 401
// with `<prefix>:unauthorized` (the shell refreshes the session and calls its `reload()`) and
// in-app links with `<prefix>:navigate` (`detail.path`). When the module cannot be loaded the
// rest of the page keeps working and a short notice takes the element's place.

const REFRESH_COOLDOWN_MS = 30_000;

type RemoteHost = HTMLElement & {
  apiBaseUrl?: string;
  getAccessToken?: () => string | null;
  reload?: () => Promise<void> | void;
};

type RemoteElementProps = {
  src: string;
  tag: string;
  eventPrefix: string;
  apiBaseUrl: string;
  attributes?: Record<string, string>;
  testId: string;
  unavailableMessage: string;
  load?: (src: string) => Promise<unknown>;
};

export function RemoteElement({
  src,
  tag,
  eventPrefix,
  apiBaseUrl,
  attributes = {},
  testId,
  unavailableMessage,
  load,
}: RemoteElementProps) {
  const container = useRef<HTMLDivElement>(null);
  const element = useRef<RemoteHost | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const navigate = useNavigate();
  const attributeKey = JSON.stringify(attributes);

  useEffect(() => {
    let active = true;
    let lastRefresh = 0;
    let created: RemoteHost | null = null;
    const onUnauthorized = async () => {
      const now = Date.now();
      if (now - lastRefresh < REFRESH_COOLDOWN_MS) return;
      lastRefresh = now;
      if (await refreshSession()) {
        await created?.reload?.();
      }
    };
    const onNavigate = (event: Event) => {
      const path = (event as CustomEvent<{ path?: unknown }>).detail?.path;
      if (typeof path === 'string' && path.startsWith('/') && !path.startsWith('//')) {
        navigate(path);
      }
    };

    setState('loading');
    loadRemote(src, load)
      .then(() => {
        if (!active || !container.current) return;
        created = document.createElement(tag) as RemoteHost;
        for (const [name, value] of Object.entries(JSON.parse(attributeKey) as Record<string, string>)) {
          created.setAttribute(name, value);
        }
        created.apiBaseUrl = apiBaseUrl;
        created.getAccessToken = () => authStorage.getAccessToken();
        created.addEventListener(`${eventPrefix}:unauthorized`, onUnauthorized);
        created.addEventListener(`${eventPrefix}:navigate`, onNavigate);
        container.current.replaceChildren(created);
        element.current = created;
        setState('ready');
      })
      .catch(() => {
        if (active) setState('failed');
      });

    return () => {
      active = false;
      if (created) {
        created.removeEventListener(`${eventPrefix}:unauthorized`, onUnauthorized);
        created.removeEventListener(`${eventPrefix}:navigate`, onNavigate);
        created.remove();
      }
      element.current = null;
    };
  }, [src, tag, eventPrefix, apiBaseUrl, attributeKey, load, navigate]);

  return (
    <div data-testid={testId}>
      {state === 'loading' && (
        <p className="text-sm text-slate-500" role="status" data-testid={`${testId}-loading`}>
          Loading…
        </p>
      )}
      {state === 'failed' && (
        <p
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
          role="alert"
          data-testid={`${testId}-unavailable`}
        >
          {unavailableMessage}
        </p>
      )}
      <div ref={container} />
    </div>
  );
}
