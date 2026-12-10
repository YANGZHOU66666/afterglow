// @ts-check
/**
 * 图片处理的自动测试：npm test
 *
 * 现有样张都没有 EXIF，所以这里现做一张「什么都有」的测试图：
 * GPS、机身和镜头序列号、作者名、旋转方向、P3 色彩配置。
 * 确认拍摄参数读得出来、隐私字段一个都不进数据、输出图片干干净净。
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import exifr from 'exifr';
import sharp from 'sharp';
import { extractExif, formatCamera, formatDate, formatShutter } from '../lib/photos/exif.js';
import { findMetadata, renderMaster } from '../lib/photos/pipeline.js';

const SETTINGS = { maxEdge: 2400, jpegQuality: 85, placeholderWidth: 16 };
const SECRETS = ['BODY-SN-123456', 'LENS-SN-654321', 'Secret Owner', '37.8', '122.4'];

/** 3000×2000 的测试图，EXIF 方向 = 6（需要顺时针转 90°），带 GPS 和序列号。 */
async function makeFixture({ width = 3000, height = 2000 } = {}) {
  return sharp({
    create: { width, height, channels: 3, background: { r: 230, g: 90, b: 40 } },
  })
    .withExif({
      IFD0: { Make: 'FUJIFILM', Model: 'X-T5', Artist: 'Secret Owner' },
      IFD2: {
        BodySerialNumber: 'BODY-SN-123456',
        LensSerialNumber: 'LENS-SN-654321',
        LensModel: 'XF23mmF1.4 R LM WR',
        FNumber: '14/10',
        ExposureTime: '1/250',
        ISOSpeedRatings: '400',
        FocalLength: '23/1',
        DateTimeOriginal: '2025:10:12 18:03:21',
      },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '37/1 48/1 30/1',
        GPSLongitudeRef: 'W',
        GPSLongitude: '122/1 28/1 45/1',
      },
    })
    .withMetadata({ orientation: 6 })
    .withIccProfile('p3')
    .jpeg({ quality: 90 })
    .toBuffer();
}

describe('测试图本身', () => {
  it('确实带着 GPS、序列号、方向和 ICC（否则后面的测试没有意义）', async () => {
    const fixture = await makeFixture();
    const all = await exifr.parse(fixture, true);
    assert.ok(all.latitude && all.longitude, '测试图应该有 GPS');
    assert.equal(all.SerialNumber ?? all.BodySerialNumber, 'BODY-SN-123456');
    assert.equal(all.LensSerialNumber, 'LENS-SN-654321');
    const meta = await sharp(fixture).metadata();
    assert.equal(meta.orientation, 6);
    assert.deepEqual(await findMetadata(fixture), ['EXIF', 'ICC'], '检查函数应该能发现元数据');
  });
});

describe('extractExif：读拍摄参数', () => {
  it('读出白名单字段，日期保持相机本地时间', async () => {
    const exif = await extractExif(await makeFixture());
    assert.deepEqual(exif, {
      camera: 'FUJIFILM X-T5',
      lens: 'XF23mmF1.4 R LM WR',
      focalLength: 23,
      aperture: 1.4,
      shutter: '1/250',
      iso: 400,
      takenAt: '2025-10-12T18:03:21',
    });
  });

  it('GPS、序列号、作者名一个都不会出现', async () => {
    const json = JSON.stringify(await extractExif(await makeFixture()));
    for (const secret of SECRETS) assert.ok(!json.includes(secret), `数据里出现了 ${secret}`);
    assert.ok(!/gps|serial|artist|latitude|longitude/i.test(json));
  });

  it('没有 EXIF 时返回 undefined，不报错', async () => {
    const plain = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#888' } })
      .jpeg()
      .toBuffer();
    assert.equal(await extractExif(plain), undefined);
  });

  it('文件损坏时返回 undefined，不报错', async () => {
    assert.equal(await extractExif(Buffer.from('not an image')), undefined);
  });
});

describe('renderMaster：生成母版图', () => {
  it('按方向转正，长边缩到 2400', async () => {
    const out = await renderMaster(await makeFixture(), SETTINGS);
    // 原图 3000×2000，方向 6 → 实际是竖图 2000×3000 → 缩到 1600×2400
    assert.equal(out.width, 1600);
    assert.equal(out.height, 2400);
    const meta = await sharp(out.data).metadata();
    assert.equal(meta.format, 'jpeg');
    assert.equal(meta.width, 1600);
    assert.equal(meta.orientation, undefined);
  });

  it('输出没有任何元数据（EXIF、XMP、IPTC、ICC、GPS）', async () => {
    const out = await renderMaster(await makeFixture(), SETTINGS);
    assert.deepEqual(await findMetadata(out.data), []);
    assert.equal(await exifr.parse(out.data, true), undefined);
    assert.equal(await exifr.gps(out.data), undefined);
    const bytes = out.data.toString('latin1');
    assert.ok(!bytes.includes('Exif\0\0'));
    for (const secret of SECRETS) assert.ok(!bytes.includes(secret), `图片里出现了 ${secret}`);
  });

  it('P3 色彩按配置文件真正换算成 sRGB（iPhone 照片都是 P3）', async () => {
    // 把 sRGB (200,100,50) 存成 P3：文件里实际的数值会变成约 (187,106,63)
    const p3 = await sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 200, g: 100, b: 50 } } })
      .withIccProfile('p3')
      .jpeg({ quality: 100, chromaSubsampling: '4:4:4' })
      .toBuffer();
    const stored = await sharp(p3).keepIccProfile().raw().toBuffer();
    assert.ok(Math.abs(stored[0] - 200) > 8, '测试图里存的应该是 P3 数值，和 sRGB 明显不同');
    const out = await renderMaster(p3, { ...SETTINGS, jpegQuality: 100 });
    const px = await sharp(out.data).raw().toBuffer();
    for (const [got, want] of [[px[0], 200], [px[1], 100], [px[2], 50]]) {
      assert.ok(Math.abs(got - want) <= 4, `输出 ${[px[0], px[1], px[2]]} 应该接近 sRGB (200,100,50)`);
    }
  });

  it('P3 色彩转成 sRGB 后去掉配置文件', async () => {
    const out = await renderMaster(await makeFixture({ width: 400, height: 300 }), SETTINGS);
    const meta = await sharp(out.data).metadata();
    assert.equal(meta.space, 'srgb');
    assert.equal(meta.icc, undefined);
  });

  it('小图不放大', async () => {
    const out = await renderMaster(await makeFixture({ width: 800, height: 600 }), SETTINGS);
    assert.equal(out.width, 600); // 方向 6，转正后是 600×800
    assert.equal(out.height, 800);
  });

  it('生成 16px 宽的 WebP 占位图，也没有元数据', async () => {
    const out = await renderMaster(await makeFixture(), SETTINGS);
    assert.match(out.placeholder, /^data:image\/webp;base64,/);
    const ph = Buffer.from(out.placeholder.split(',')[1], 'base64');
    const meta = await sharp(ph).metadata();
    assert.equal(meta.width, 16);
    assert.equal(meta.height, 24);
    assert.deepEqual(await findMetadata(ph), []);
    assert.ok(out.placeholder.length < 1000, '占位图应该很小');
  });

  it('文件损坏时抛错（脚本会记下这张，继续处理其他照片）', async () => {
    await assert.rejects(renderMaster(Buffer.from('not an image'), SETTINGS));
  });
});

describe('格式化', () => {
  it('快门', () => {
    assert.equal(formatShutter(1 / 250), '1/250');
    assert.equal(formatShutter(1 / 8000), '1/8000');
    assert.equal(formatShutter(0.25), '1/4');
    assert.equal(formatShutter(0.5), '1/2');
    assert.equal(formatShutter(0.3), '0.3');
    assert.equal(formatShutter(2), '2');
    assert.equal(formatShutter(30), '30');
  });

  it('相机名去重', () => {
    assert.equal(formatCamera('Canon', 'Canon EOS R5'), 'Canon EOS R5');
    assert.equal(formatCamera('FUJIFILM', 'X-T5'), 'FUJIFILM X-T5');
    assert.equal(formatCamera('NIKON CORPORATION', 'NIKON Z 8'), 'NIKON Z 8');
    assert.equal(formatCamera(undefined, 'X100V'), 'X100V');
  });

  it('日期', () => {
    assert.equal(formatDate('2025:10:12 18:03:21'), '2025-10-12T18:03:21');
    assert.equal(formatDate('0000:00:00 00:00:00'), undefined);
    assert.equal(formatDate(undefined), undefined);
  });
});
