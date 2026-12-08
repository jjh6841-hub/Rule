import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// public/404.html 이 sessionStorage 에 저장한 원래 경로를 되돌린다.
// (GitHub Pages 는 /Rule/law/123 처럼 파일이 없는 경로에 404.html 을 돌려주므로,
//  새로고침·공유 링크에서도 그 화면이 다시 뜨게 하려면 BrowserRouter 가 마운트되기 전에
//  history 를 고쳐야 한다.)
try {
  const saved = sessionStorage.getItem('spa-redirect')
  if (saved) {
    sessionStorage.removeItem('spa-redirect')
    const base = import.meta.env.BASE_URL.replace(/\/$/, '') // '/Rule'
    window.history.replaceState(null, '', base + saved)
  }
} catch {
  // 저장소 접근이 막힌 브라우저에서는 그냥 홈으로 시작한다.
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
