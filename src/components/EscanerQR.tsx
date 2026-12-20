// Lectura de etiquetas QR con la cámara (navegadores con BarcodeDetector, como Chrome en Android).
import { useEffect, useRef, useState } from 'react';
import { Aviso, Boton, Modal } from './ui';

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
declare global { interface Window { BarcodeDetector?: new (o: { formats: string[] }) => Detector } }

export const hayEscaner = () => typeof window !== 'undefined' && !!window.BarcodeDetector && !!navigator.mediaDevices?.getUserMedia;

export function EscanerQR({ onLeido, onCerrar }: { onLeido: (texto: string) => void; onCerrar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stream: MediaStream | null = null, activo = true;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const det = new window.BarcodeDetector!({ formats: ['qr_code'] });
        const ciclo = async () => {
          if (!activo || !video.current) return;
          try { const r = await det.detect(video.current); if (r[0]) { onLeido(r[0].rawValue); return; } } catch { /* cuadro sin código */ }
          requestAnimationFrame(ciclo);
        };
        ciclo();
      } catch { setError('No se pudo abrir la cámara. Revise el permiso de cámara del navegador.'); }
    })();
    return () => { activo = false; stream?.getTracks().forEach((t) => t.stop()); };
  }, [onLeido]);
  return (
    <Modal titulo="Escanear etiqueta QR" onCerrar={onCerrar} pie={<Boton onClick={onCerrar}>Cancelar</Boton>}>
      {error ? <Aviso tono="rojo">{error}</Aviso> : <video ref={video} className="aspect-square w-full rounded-xl bg-grafito-900 object-cover" muted playsInline />}
      <p className="text-sm text-grafito-500">Apunte la cámara a la etiqueta del insumo.</p>
    </Modal>
  );
}

/** Extrae el insumo de un texto leído: URL de la ficha (…#/insumo/ID) o código INS-001. */
export function insumoDesdeQR<T extends { id: string; codigo: string }>(texto: string, insumos: T[]): T | undefined {
  const m = texto.match(/insumo\/([0-9a-f-]{36})/i);
  if (m) return insumos.find((i) => i.id === m[1]);
  const c = texto.trim().toUpperCase();
  return insumos.find((i) => i.codigo === c);
}
