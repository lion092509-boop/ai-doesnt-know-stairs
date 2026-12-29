import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles.css';
import './styles/notice.css';
import './styles/phone.css';
import App from './App';

// 못 받은 사진은 깨진 그림 대신 옅은 바탕으로 보인다. 지도 조각은 지도가 따로 다시 받는다.
document.addEventListener(
  'error',
  (e) => {
    if (e.target instanceof HTMLImageElement && !e.target.classList.contains('leaflet-tile')) e.target.classList.add('photo-missing');
  },
  true
);

// 앱이 떴으니 index.html의 '준비하고 있어요' 안내는 지운다.
document.getElementById('boot-notice')?.remove();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
