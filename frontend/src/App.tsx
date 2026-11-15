import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import { AppShell } from './components/AppShell'
import { EstimatePage } from './pages/EstimatePage'
import { HistoryPage } from './pages/HistoryPage'
import { ResultPage } from './pages/ResultPage'
import { TariffsPage } from './pages/TariffsPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<EstimatePage />} />
          <Route path="resultat" element={<ResultPage />} />
          <Route path="historique" element={<HistoryPage />} />
          <Route path="tarifs" element={<TariffsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
