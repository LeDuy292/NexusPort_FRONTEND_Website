import React from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import MainLayout from '../../src/layouts/MainLayout'
import DepartureOutcomes from '../../src/features/terminal-operations/DepartureOutcomes'
import ContainerInventory from '../../src/features/terminal-operations/ContainerInventory'
import '../../src/index.css'

createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={['/departure-outcomes']}><Routes><Route element={<MainLayout />}>
  <Route path="/departure-outcomes" element={<DepartureOutcomes />} />
  <Route path="/departure-outcomes/:id" element={<DepartureOutcomes />} />
  <Route path="/container-inventory" element={<ContainerInventory />} />
</Route></Routes></MemoryRouter>)
