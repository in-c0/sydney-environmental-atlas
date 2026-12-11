// Event contract (CVF spec DECISION-2026-11-08 §3). One row per event: name, environment
// (production | test | synthetic), source (client | server | stripe), pseudonymous actor, path, small props.
// Never stored: raw email, IP, query strings, payment details.
import { db, insertEvent, pseudo } from './store.js';

// Events a browser may send. Account and money events are server-only, so a page cannot forge them.
export const CLIENT_EVENTS = new Set(['view', 'search', 'place_card', 'pro_interest', 'signin_open', 'cta', 'feedback',
  // SHOWHAUS Studio walkthrough (dist/showhaus/studio): props.kind = 'studio:<slug>', props.step = '<building><level>'
  'play', 'floor', 'embed_copy',
  // Claim flow (dist/showhaus/claim): props.kind = 'claim:<slug>'. claim_submitted / claim_verified are server-only.
  // Walk listings (dist/showhaus/walk): props.kind = 'walk:<slug>', props.step = room name, props.cta = which button.
  // upgrade_interest is the demand signal for the photoreal tier while it has no price; upgrade_interest_cancel takes one vote back
  // (demand = interest − cancels).
  'walk_open', 'walk_room', 'upgrade_open', 'upgrade_interest', 'upgrade_interest_cancel',
  'leave', // one per page view: props.secs visible, props.scroll deepest %
  'start_path', // homepage start screen: props.cta = walk | rent | builder | hunt
  'hunt_view', 'hunt_add', 'hunt_remove', // hunt board (dist/showhaus/hunt): props.kind = shared | own
  // arrange (dist/showhaus/arrange): props.kind = start:movers | start:listing | plan:<slug> | room | board:own | board:shared,
  // arrange_add props.cta = palette | mine | copy (props.kind = furniture type), arrange_3d props.cta = open | above | inside
  // arrange_remind props.cta = open | ics (props.kind = days-to-date bucket) | wa-self
  'arrange_view', 'arrange_start', 'arrange_add', 'arrange_3d', 'arrange_copy', 'arrange_remind',
  'claim_viewed', 'claim_started', 'claim_signup', 'claim_guest', 'share_link_copied',
  // landing (dist/showhaus/landing): props.kind = panel id a..e, props.cta = modal | app, props.step = seconds watched
  'landing_panel', 'landing_cta', 'landing_find', 'landing_local']);
export const SERVER_EVENTS = new Set(['signup', 'login', 'logout', 'checkout_started', 'checkout_abandoned',
  'payment_succeeded', 'payment_failed', 'payment_pending', 'refund', 'dispute', 'claim_submitted', 'claim_verified',
  'listing_private', 'finishes_requested', 'home_suggested', 'fix_reported', 'upgrade_notify', 'hunt_check', 'hunt_share', 'hunt_comment', 'arrange_share',
  // SHOWHAUS Pro (src/subscribe.js): a business asked for its free first listing; Stripe subscription lifecycle (src/ops/stripe.js)
  'pro_start', 'subscription_started', 'subscription_renewed', 'subscription_cancelled']); // a claimant made a listing private / asked for their real finishes (paid)
// Events that page the owner during a sprint (CVF polls them; see /api/ops/summary).
export const ALERT_EVENTS = new Set(['pro_start', 'subscription_started', 'subscription_cancelled', 'checkout_started', 'payment_succeeded', 'payment_failed', 'dispute', 'claim_submitted', 'listing_private', 'finishes_requested']);

const BOT_UA = /cvf-e2e|cvf-promise-probe|headlesschrome|playwright|bot\b|crawler|spider|slurp|facebookexternalhit|preview/i;
const PROD_HOSTS = new Set(['showhaus.app', 'www.showhaus.app']);

// Production only on the real host and only for traffic that does not mark itself as a probe.
// A request can downgrade itself to synthetic, never upgrade test → production.
export function environmentOf(request, { claimed } = {}) {
  const host = new URL(request.url).hostname;
  const ua = request.headers.get('user-agent') || '';
  if (request.headers.get('x-cvf-synthetic') === '1' || claimed === 'synthetic' || BOT_UA.test(ua)) return 'synthetic';
  return PROD_HOSTS.has(host) ? 'production' : 'test';
}

const clip = (v, n = 80) => (v == null ? undefined : String(v).slice(0, n));
const cleanPath = p => { try { return new URL(p, 'https://x').pathname.slice(0, 120); } catch { return null; } };
function cleanProps(name, p = {}) {
  const out = {};
  for (const k of ['step', 'plan', 'lens', 'kind', 'cta', 'utm_source', 'utm_medium', 'utm_campaign']) if (p[k] != null) out[k] = clip(p[k], 60);
  if (p.ref) { try { out.ref = new URL(p.ref).hostname.slice(0, 80); } catch { /* not a URL: drop */ } }
  if (p.postcode != null && /^\d{4}$/.test(String(p.postcode))) out.postcode = String(p.postcode); // area, not a person
  if (p.kit != null && /^[a-z0-9-]{3,80}$/.test(String(p.kit))) out.kit = String(p.kit); // listing-kit slug = a street address page, not a person
  if (name === 'leave') { // dwell time: whole seconds (capped at 6 h) and deepest scroll %
    const secs = Number(p.secs), scroll = Number(p.scroll);
    if (Number.isFinite(secs) && secs >= 0) out.secs = Math.min(Math.round(secs), 21600);
    if (Number.isFinite(scroll) && scroll >= 0) out.scroll = Math.min(Math.round(scroll), 100);
  }
  return Object.keys(out).length ? out : undefined;
}

// Record an event decided by the server (signup, login, checkout_started, webhook outcomes).
export async function track(env, ev) {
  const d = await db(env);
  const at = ev.at || new Date().toISOString();
  await Promise.all([d ? insertEvent(d, { ...ev, at }) : null, mirrorToPostHog(env, { ...ev, at })]);
  return !!d;
}

// Server-decided events also go to PostHog (public project key, product=showhaus) so funnels there include
// checkout_started / payment_* that never pass through the browser. Pseudonymous actor only; never an email.
const POSTHOG_KEY = 'phc_z7qYzteR85WcVGvZjZLVAH6v7VM42Z3ik4WU8dBMfTVJ';
// Same rule as dist/showhaus/lib/ph.js: a URL or path reaches PostHog as origin + path only (no ?query, no #fragment).
export const stripUrl = v => {
  if (typeof v !== 'string') return v;
  try { if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) { const u = new URL(v); return u.origin + u.pathname; } } catch { /* not a URL: cut below */ }
  return v.split(/[?#]/)[0];
};
const stripProps = (p = {}) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === 'string' && (/url|href|referrer|path/i.test(k) || /^https?:\/\//i.test(v)) ? stripUrl(v) : v]));
export async function mirrorToPostHog(env, ev, fetchImpl = fetch) {
  const key = (env && env.POSTHOG_PROJECT_KEY) || POSTHOG_KEY;
  if (!key || !env || env.POSTHOG_MIRROR !== 'on' || ev.env === 'synthetic') return false; // opt-in: tests and probes never reach PostHog
  const body = { api_key: key, event: 'sh_' + ev.name, distinct_id: ev.ph || ev.actor || 'showhaus-server', timestamp: ev.at,
    properties: { ...stripProps(ev.props || {}), product: 'showhaus', source: ev.source || 'server', environment: ev.env || 'production', path: stripUrl(ev.path), $process_person_profile: false } };
  try { const r = await fetchImpl('https://us.i.posthog.com/i/v0/e/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return r.ok; }
  catch { return false; }
}

// POST /api/e — beacon from the page. Body: { name, anon?, path?, env?: 'synthetic', props? }.
export async function handleBeacon(request, env, ctx, { userId } = {}) {
  let body;
  try { body = JSON.parse(await request.text() || '{}'); } catch { return new Response('bad json', { status: 400 }); }
  if (!CLIENT_EVENTS.has(body.name)) return new Response('unknown event', { status: 400 });
  const d = await db(env);
  if (!d) return new Response(null, { status: 204, headers: { 'x-ops': 'store-unbound' } });
  const environment = environmentOf(request, { claimed: body.env });
  // Signed-in visitors are identified by their account pseudonym, others by a random per-browser id.
  const actor = userId ? 'u:' + userId : body.anon ? 'a:' + await pseudo(d, 'anon', clip(body.anon, 64)) : null;
  ctx.waitUntil(insertEvent(d, { name: body.name, env: environment, source: 'client', actor, path: cleanPath(body.path || '/'), props: cleanProps(body.name, body.props) }));
  return new Response(null, { status: 204 });
}
