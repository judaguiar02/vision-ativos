// Leitura de código de barras / QR pela câmera do celular
import { modal, toast } from '../util.js';

export async function scanCode() {
  let scanner = null;
  const result = await modal('Ler código', '<div id="reader" class="reader"></div><p class="muted center">Aponte a câmera para o código de barras ou QR code da plaqueta.</p>', {
    actions: [{ label: 'Cancelar', value: null }],
    onOpen: async (_w, close) => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        scanner = new Html5Qrcode('reader', { verbose: false });
        await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 260, height: 140 } },
          (text) => close(text.trim()), () => {});
      } catch (e) {
        toast('Não foi possível abrir a câmera. Verifique a permissão do navegador ou digite o número.', 'err', 5000);
        close(null);
      }
    },
  });
  try { if (scanner) { await scanner.stop(); scanner.clear(); } } catch {}
  if (result && navigator.vibrate) navigator.vibrate(80);
  return result;
}
