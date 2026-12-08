// Reads only image headers. A valid header shows a file is an image of a given size, not what it depicts.
const sofMarkers=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);

export function imageInfo(bytes){
 if(bytes.length>=24&&bytes.readUInt32BE(0)===0x89504e47&&bytes.readUInt32BE(4)===0x0d0a1a0a&&bytes.toString('latin1',12,16)==='IHDR')
  return {format:'png',width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};
 if(bytes.length>=4&&bytes[0]===0xff&&bytes[1]===0xd8){
  let i=2;
  while(i+9<bytes.length){
   if(bytes[i]!==0xff){i++;continue;}
   const marker=bytes[i+1];
   if(marker===0xff){i++;continue;}
   if(marker===0x01||(marker>=0xd0&&marker<=0xd8)){i+=2;continue;}
   if(marker===0xd9||marker===0xda)return null;
   if(sofMarkers.has(marker))return {format:'jpeg',width:bytes.readUInt16BE(i+7),height:bytes.readUInt16BE(i+5)};
   i+=2+bytes.readUInt16BE(i+2);
  }
 }
 return null;
}
