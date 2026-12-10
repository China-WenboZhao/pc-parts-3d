// Synthetic software fixture only: these files are synthetic test images, not physical evidence.
import {deflateSync} from 'node:zlib';import {encodePng} from './render.mjs';
const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(buf){let c=0xffffffff;for(const b of buf)c=crcTable[(c^b)&0xff]^(c>>>8);return (c^0xffffffff)>>>0;}
function pngChunk(type,data){const out=Buffer.alloc(12+data.length);out.writeUInt32BE(data.length,0);out.write(type,4,'latin1');data.copy(out,8);out.writeUInt32BE(crc32(out.subarray(4,8+data.length)),8+data.length);return out;}
// Valid black 8-bit grayscale PNG of the given size. The label goes in a tEXt chunk so different labels give different bytes.
export function syntheticPng(width,height,label){
 const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=0;
 const pixels=Buffer.alloc((width+1)*height);
 return Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),pngChunk('IHDR',header),pngChunk('tEXt',Buffer.from('Comment\0SYNTHETIC '+label,'latin1')),pngChunk('IDAT',deflateSync(pixels)),pngChunk('IEND',Buffer.alloc(0))]);
}
// A SYNTHETIC RGB photo drawn in the test: a background colour, then each rectangle filled in order.
// rects: [{box: [x0, y0, x1, y1], color: [r, g, b]}], in pixels, x1 and y1 exclusive.
export function drawnPng(width, height, rects, background = [235, 235, 230]) {
 const rgb = Buffer.alloc(width * height * 3);
 for (let p = 0; p < width * height; p++) rgb.set(background, p * 3);
 for (const {box: [x0, y0, x1, y1], color} of rects) for (let y = Math.max(0, y0); y < Math.min(height, y1); y++) for (let x = Math.max(0, x0); x < Math.min(width, x1); x++) rgb.set(color, (y * width + x) * 3);
 return encodePng(width, height, rgb);
}
