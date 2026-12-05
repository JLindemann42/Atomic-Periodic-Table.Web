// The purchase confirmation email, sent by api/purchase-mail.php (src/server/purchase-mail.php) after a purchase is
// registered in the buyer's account. Its texts are translated like the rest of the site; the build writes them for
// every language to api/mail-texts.json, with {placeholders} kept for the PHP script to fill in.
import { _t } from './i18n.mjs';

export const MAIL_TEXTS = {
  subject: _t('Your purchase: {plan}'),
  greeting: _t('Hi {name},'),
  thanks: _t('Thank you for buying {plan} for Atomic - Periodic Table! It is now active on your account ({email}).'),
  use: _t('Sign in with this Google account on the website to use it:'),
  receipt: _t('Stripe sends the receipt for the payment in a separate email.'),
  order: _t('Order: {session}'),
  signoff: _t('Best regards,'),
};

/** The products, by the purchase key the Payment Links return with (src/tiers.mjs), and the plan each one names. */
export const MAIL_PLANS = {
  pro: 'Web PRO',
  pro_plus: 'Web PRO+',
  pro_plus_upgrade: 'Web PRO+',
  ultimate: 'PRO+ Ultimate',
  ultimate_upgrade: 'PRO+ Ultimate',
};

/** { lang: { subject, greeting, ... } } for the PHP script, from each language's translations. */
export function mailTexts(languages, makeT) {
  const out = {};
  for (const lang of languages) {
    const t = makeT(lang);
    out[lang] = Object.fromEntries(Object.entries(MAIL_TEXTS).map(([k, s]) => [k, t(s)]));
  }
  return out;
}
