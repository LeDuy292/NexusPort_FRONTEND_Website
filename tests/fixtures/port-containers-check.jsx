import React from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Routes, Route, Navigate } from 'react-router-dom'
import MainLayout from '../../src/layouts/MainLayout'
import DepartureOutcomes from '../../src/features/terminal-operations/DepartureOutcomes'
import '../../src/index.css'

const entry = new URLSearchParams(location.search).has('legacy') ? '/container-inventory' : '/departure-outcomes'
createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={[entry]}><Routes><Route element={<MainLayout />}>
  <Route path="/departure-outcomes" element={<DepartureOutcomes />} />
  <Route path="/departure-outcomes/:id" element={<DepartureOutcomes />} />
  <Route path="/container-inventory" element={<Navigate to="/departure-outcomes" replace />} />
</Route></Routes></MemoryRouter>)
