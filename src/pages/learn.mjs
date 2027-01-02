// Learn: the Android app's Learn tab (LearnFragment, GuideActivity). Guides and articles are the homepage's posts
// (jlindemann.se), read and laid out by assets/learn.js; the Flashcards tab is the flashcards (assets/flashcards.js).
import { html, raw } from '../format.mjs';
import { _t } from '../i18n.mjs';
import { flashcardsBody } from './tools.mjs';

export function learnPage(site) {
  const t = site.t;
  const tabs = [['all', _t('All')], ['guides', _t('Guides')], ['articles', _t('Articles')], ['flashcards', _t('Flashcards')]];
  return {
    path: 'learn/',
    title: t('Learn'),
    heading: t('Learn'),
    description: t('Guides and articles about chemistry and the periodic table, with quick checks and quizzes, and flashcard games with levels and XP.'),
    navKey: 'learn/',
    bodyClass: 'page-learn',
    body: html`<div class="learn" data-learn data-posts="${site.dataHref('learn/posts.json')}" data-posts-live="${site.config.learnPostsUrl}">
      <div class="learn-toolbar">
      <div class="learn-chips" role="tablist" aria-label="${t('Learn')}">
        ${raw(tabs.map(([id, label], i) => `<button class="learn-chip" type="button" role="tab" id="learn-tab-${id}" aria-controls="learn-panel-${id}" aria-selected="${i === 0}" data-learn-tab="${id}">${t(label)}</button>`).join(''))}
      </div>
      <div class="learn-search"><input class="text-input" type="search" placeholder="${t('Search guides and articles')}" aria-label="${t('Search guides and articles')}" data-learn-search></div>
      </div>
      <div class="learn-panels" data-learn-panels>
        <section class="learn-panel" id="learn-panel-all" role="tabpanel" aria-labelledby="learn-tab-all" data-learn-panel="all"><p class="muted">${t('Loading…')}</p></section>
        <section class="learn-panel" id="learn-panel-guides" role="tabpanel" aria-labelledby="learn-tab-guides" data-learn-panel="guides" hidden></section>
        <section class="learn-panel" id="learn-panel-articles" role="tabpanel" aria-labelledby="learn-tab-articles" data-learn-panel="articles" hidden></section>
        <section class="learn-panel" id="learn-panel-flashcards" role="tabpanel" aria-labelledby="learn-tab-flashcards" data-learn-panel="flashcards" hidden>${flashcardsBody(site)}</section>
      </div>
      <article class="learn-reader" data-learn-reader hidden></article>
    </div>
    <script type="module" src="${site.asset('learn.js')}?v=${site.assetVersion}"></script>
    <script type="module" src="${site.asset('flashcards.js')}?v=${site.assetVersion}"></script>`,
  };
}
