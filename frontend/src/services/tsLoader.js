// Leitor de rede do MPEG-TS, usado pela mpegts.js no lugar do leitor dela.
// O original, ao sair do vídeo, só fecha a conexão quando chega o próximo pedaço, e pode lançar um erro solto se a rede cai nesse momento.
// Este fecha na hora: a conexão com a fonte não fica aberta depois que a pessoa sai do canal.
export function tsLoader({ BaseLoader, LoaderStatus, LoaderErrors }) {
  return class TsLoader extends BaseLoader {
    constructor() {
      super('telaplay-fetch');
      this._needStash = true;
      this.ctl = new AbortController();
    }

    async open({ url, withCredentials }, { from, to }) {
      const { signal } = this.ctl;
      const fail = (type, msg, code = -1) => { this._status = LoaderStatus.kError; this._onError?.(type, { code, msg }); };
      this._status = LoaderStatus.kConnecting;
      let received = 0, expected = null;
      try {
        const res = await fetch(url, { signal, credentials: withCredentials ? 'include' : 'omit', headers: from > 0 || to > 0 ? { Range: `bytes=${from}-${to > 0 ? to : ''}` } : {} });
        if (!res.ok) { fail(LoaderErrors.HTTP_STATUS_CODE_INVALID, res.statusText, res.status); return; }
        if (res.headers.has('content-length')) { expected = Number(res.headers.get('content-length')); if (expected) this._onContentLengthKnown?.(expected); }
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (signal.aborted) return;
          if (done) break;
          this._status = LoaderStatus.kBuffering;
          const start = from + received;
          received += value.byteLength;
          this._onDataArrival?.(value.buffer, start, received);
        }
      } catch (e) {
        if (!signal.aborted) fail(received ? LoaderErrors.EARLY_EOF : LoaderErrors.EXCEPTION, e.message);
        return;
      }
      if (expected && received < expected) { fail(LoaderErrors.EARLY_EOF, 'conexão encerrada antes do fim'); return; }
      this._status = LoaderStatus.kComplete;
      this._onComplete?.(from, from + received - 1);
    }

    abort() { this.ctl.abort(); this._status = LoaderStatus.kComplete; }
    destroy() { this.abort(); super.destroy(); }
  };
}
