// @ts-check
/**
 * 等高行的换行（ARCHITECTURE.md 8.3；算法来自定稿原型 v6）。
 * 对每一种「从第 i 张到第 j 张排成一行」算出铺满时的行高 h，和基准行高比，越接近越好
 * （按 ln(h/H) 的平方计分；超出 lo–hi 倍再重罚），再用动态规划找总分最小的分法。
 * 照片顺序不变，每一行都正好铺满，所以最后一行也是满的。
 *
 * 这个文件会在构建时剥掉 export 内联进页面：不能有 import，顶层只能有 export function。
 */

/**
 * @param {number[]} ratios 每张照片的宽高比
 * @param {{ width: number, gap: number, targetHeight: number, lo?: number, hi?: number, maxPerRow?: number }} options
 * @returns {number[]} 每一行放几张
 */
export function justifyRows(ratios, options) {
  var n = ratios.length;
  if (!n) return [];
  var W = options.width, g = options.gap, H = options.targetHeight;
  var LO = options.lo || 0.7, HI = options.hi || 1.45, MAXN = options.maxPerRow || 12;
  var best = [0], from = [0];
  for (var j = 1; j <= n; j++) {
    best[j] = Infinity;
    from[j] = j - 1;
    var S = 0;
    for (var i = j - 1; i >= 0 && j - i <= MAXN; i--) {
      S += ratios[i];
      var h = (W - (j - i - 1) * g) / S;
      var x = Math.log(h / H);
      var cost = x * x;
      if (h > H * HI) cost += 1 + 30 * Math.pow(Math.log(h / (H * HI)), 2);
      if (h < H * LO) cost += 1 + 30 * Math.pow(Math.log((H * LO) / h), 2);
      if (best[i] + cost < best[j]) { best[j] = best[i] + cost; from[j] = i; }
      if (h < H * 0.35) break;
    }
  }
  var rows = [];
  for (var k = n; k > 0; k = from[k]) rows.unshift(k - from[k]);
  return rows;
}
