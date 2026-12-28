// Small questions in the terminal. Without a terminal (CI, an AI agent) nothing is asked.
import { createInterface } from 'node:readline';

export const interactive = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

// The answer, or null when the input is closed. One interface per question: a script started next needs the input.
export function ask(question) {
  return new Promise(done => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.on('SIGINT', () => { console.log(); process.exit(130); });
    rl.once('close', () => done(null));
    rl.question(question, answer => { done(answer.trim()); rl.close(); });
  });
}

// No terminal: false, so nothing is changed without a person agreeing
export async function confirm(question, yes = true) {
  if (!interactive()) return false;
  const answer = await ask(`${question} [${yes ? 'Y/n' : 'y/N'}] `);
  return answer === '' ? yes : /^(y|yes|c|có|co)$/i.test(answer ?? '');
}

// "1, 3" -> [0, 2]; null if something in it is not on the list
export function picks(text, count) {
  const list = [...new Set(text.split(/[\s,]+/).filter(Boolean).map(Number))];
  return list.length && list.every(n => Number.isInteger(n) && n >= 1 && n <= count) ? list.map(n => n - 1) : null;
}

// The chosen values of [{ label, value }], or null to go back
export async function choose(title, items, { many = false, back = 'quay lại' } = {}) {
  console.log(`\n${title}`);
  items.forEach((item, i) => console.log(`  ${i + 1}  ${item.label}`));
  for (;;) {
    const answer = await ask(`Chọn số${many ? ', nhiều số thì cách nhau bằng dấu phẩy' : ''} (Enter: ${back}): `);
    if (!answer) return null;
    const list = picks(answer, items.length);
    if (list && (many || list.length === 1)) return list.map(i => items[i].value);
    console.log(`Nhập số từ 1 đến ${items.length}.`);
  }
}
