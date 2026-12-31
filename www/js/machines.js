// 利用者が編集・追加した機種スペックの形（続行・ヤメ判断は v1.8 で小役カウンターアプリに移した）。
// 保存済みのデータとバックアップを読み込むためだけに残している。確率は設定1〜6の分母、rate は機械割（%）。

const SPEC_FIELDS = [
  { key: 'bb', label: 'BIG', required: true },
  { key: 'bbSolo', label: '単独BIG' },
  { key: 'bbCherry', label: 'チェリーBIG' },
  { key: 'rb', label: 'REG', required: true },
  { key: 'rbSolo', label: '単独REG' },
  { key: 'rbCherry', label: 'チェリーREG' },
  { key: 'grape', label: 'ブドウ' },
  { key: 'cherry', label: 'チェリー' },
  { key: 'rate', label: '機械割（%）', required: true },
];

/** スペックの入力チェック。6つの正の数の配列にそろえる（任意項目は空なら undefined） */
export function normalizeSpec(input) {
  const name = String(input.name ?? '').trim().slice(0, 40);
  if (!name) throw new Error('機種名を入力してください');
  const spec = { id: String(input.id || ''), name };
  for (const f of SPEC_FIELDS) {
    const raw = input[f.key];
    const list = Array.isArray(raw) ? raw : String(raw ?? '').split(/[,、\s]+/).filter(Boolean);
    if (!list.length) {
      if (f.required) throw new Error(`${f.label}の数値を入力してください`);
      continue;
    }
    const nums = list.map(Number);
    const ok = nums.length === 6 && nums.every((n) => Number.isFinite(n) && (f.key === 'rate' ? n >= 50 && n <= 200 : n > 1 && n < 100000));
    if (!ok) throw new Error(`${f.label}は設定1〜6の6つの数を入力してください${f.key === 'rate' ? '' : '（1/273.1 なら 273.1）'}`);
    spec[f.key] = nums;
  }
  return spec;
}
