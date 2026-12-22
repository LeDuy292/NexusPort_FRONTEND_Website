import React from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import TerminalCall from '../../src/features/terminal-operations/TerminalCall'
import '../../src/index.css'

const key = 'export:11111111-1111-4111-8111-111111111111'
const stage = new URLSearchParams(location.search).get('stage') || 'discharge'
createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={[`/dispatcher/terminal-operations/${stage}/${key}`]}><Routes>
  <Route path="/dispatcher/terminal-operations/discharge/:callKey" element={<TerminalCall discharge />} />
  <Route path="/dispatcher/terminal-operations/loading/:callKey" element={<TerminalCall />} />
</Routes></MemoryRouter>)
