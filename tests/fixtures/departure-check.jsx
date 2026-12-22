import React from 'react'
import {createRoot} from 'react-dom/client'
import {MemoryRouter,Route,Routes} from 'react-router-dom'
import TerminalCall from '../../src/features/terminal-operations/TerminalCall'
import DepartureOutcomes from '../../src/features/terminal-operations/DepartureOutcomes'
const outcomes=new URLSearchParams(location.search).get('view')==='outcomes'
createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={[outcomes?'/departure-outcomes/11111111-1111-4111-8111-111111111111':'/dispatcher/terminal-operations/loading/export:test']}><Routes>
 <Route path="/dispatcher/terminal-operations/loading/:callKey" element={<TerminalCall />} />
 <Route path="/departure-outcomes/:id" element={<DepartureOutcomes />} />
</Routes></MemoryRouter>)
