// The only browser polyfill the exporter needs in Node: GLTFExporter reads its merged Blob through FileReader.
// Installed once, only when the host has no FileReader of its own.
class NodeFileReader {
  constructor() {
    this.result = null;
    this.error = null;
    this.onload = null;
    this.onloadend = null;
    this.onerror = null;
  }

  readAsArrayBuffer(blob) {
    this.#read(blob, buffer => buffer);
  }

  readAsDataURL(blob) {
    this.#read(blob, buffer => 'data:' + (blob.type || 'application/octet-stream') + ';base64,' + Buffer.from(buffer).toString('base64'));
  }

  #read(blob, convert) {
    blob.arrayBuffer().then(
      buffer => {
        this.result = convert(buffer);
        this.onload?.({target: this});
        this.onloadend?.({target: this});
      },
      error => {
        this.error = error;
        this.onerror?.({target: this});
        this.onloadend?.({target: this});
      }
    );
  }
}

if (typeof globalThis.FileReader === 'undefined') globalThis.FileReader = NodeFileReader;
