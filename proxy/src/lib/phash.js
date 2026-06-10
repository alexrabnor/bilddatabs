// Lightweight average-hash (aHash) perceptual hash using sharp.
// Good enough to catch the same photo coming from two different sources.
import sharp from "sharp";

export async function pHash(buffer) {
  try {
    const size = 8;
    const data = await sharp(buffer)
      .greyscale()
      .resize(size, size, { fit: "fill" })
      .raw()
      .toBuffer();
    const avg = data.reduce((a, b) => a + b, 0) / data.length;
    let bits = "";
    for (const px of data) bits += px >= avg ? "1" : "0";
    // Pack 64 bits into a hex string.
    let hex = "";
    for (let i = 0; i < 64; i += 4) {
      hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    }
    return hex;
  } catch {
    return null;
  }
}
