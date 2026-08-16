/**
 * 路由：/ 会话列表 → /sessions/:id 会话工作台。
 */
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { SessionsPage } from '@/pages/SessionsPage';
import { SessionPage } from '@/pages/SessionPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<SessionsPage />} />
        <Route path="/sessions/:id" element={<SessionPage />} />
      </Routes>
    </BrowserRouter>
  );
}