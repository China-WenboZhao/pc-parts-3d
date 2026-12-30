// The only browser polyfill the exporter needs in Node: GLTFExporter reads its merged Blob through FileReader, with
// readAsArrayBuffer for binary export, the only kind exportGlb does. Installed once, only when the host has no
// FileReader of its own.
class NodeFileReader {
  constructor() {
    this.result = null;
    this.error = null;
    this.onload = null;
    this.onloadend = null;
    this.onerror = null;
  }

  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(
      buffer => {
        this.result = buffer;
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
