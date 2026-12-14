import assert from 'node:assert/strict';
import { conversationDisplayTitle as clean } from '../web/chat-conversations.js';
assert.equal(clean('/[koi-reader-rewrite](/Users/zoya/project...'), 'koi-reader-rewrite');
assert.equal(clean('/[koi-reader-rewrite] (/Users/zoya/project...'), 'koi-reader-rewrite');
assert.equal(clean('[Документ](/home/user/report.md) — обсудим'), 'Документ — обсудим');
assert.equal(clean('Можем расписать эту карточку?'), 'Можем расписать эту карточку?');
assert.equal(clean('Сравнить [A] и [B]'), 'Сравнить [A] и [B]');
console.log('PASS: display titles strip link markup and truncated paths without renaming conversations');
