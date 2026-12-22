export function searchDepartureOutcomes(items = [], search = '') {
  const query = search.trim().toLocaleLowerCase('vi')
  return items.filter(item => [item.containerNumber, item.vesselName, item.voyageNumber, item.bookingNumber]
    .filter(Boolean).join(' ').toLocaleLowerCase('vi').includes(query))
    .sort((a, b) => (Date.parse(b.recordedAt) || 0) - (Date.parse(a.recordedAt) || 0) || String(a.id).localeCompare(String(b.id)))
}
