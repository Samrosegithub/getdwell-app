import { useEffect, useRef } from 'react';

export default function QRCode() {
  const ref = useRef();

  useEffect(() => {
    if (!ref.current || ref.current.children.length > 0) return;
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js';
    script.onload = () => {
      new window.QRCode(ref.current, {
        text: 'https://pawpal.co/download',
        width: 160, height: 160,
        colorDark: '#7c3aed', colorLight: '#ffffff',
        correctLevel: window.QRCode.CorrectLevel.H,
      });
    };
    document.head.appendChild(script);
  }, []);

  return <div ref={ref} />;
}
