import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CloudDownload, CloudUpload, Download, FileImage, Settings2, Plus, Trash2, X, Check, Stethoscope, Sparkles, Moon, Sun, Copy, Menu, FileSpreadsheet, Tag, Smartphone } from 'lucide-react'
import * as XLSX from 'xlsx'
import { toPng } from 'html-to-image'
import latestGasCode from '../gas/Code.gs?raw'

type Shift = 'morning' | 'afternoon' | 'night'
type Doctor = { id: string; name: string; color: string }
type Day = { date: string; shifts: Record<Shift, string>; note: string }
type Holidays = Record<string, string>
type NoteTag = { name: string; color: string }
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }> }
const STORAGE = 'consult-ent-schedule-v1'
const colors = [
  { bg: '#e0f2fe', text: '#0369a1', ring: '#7dd3fc' }, { bg: '#dcfce7', text: '#15803d', ring: '#86efac' },
  { bg: '#fef3c7', text: '#b45309', ring: '#fcd34d' }, { bg: '#fce7f3', text: '#be185d', ring: '#f9a8d4' },
  { bg: '#ede9fe', text: '#6d28d9', ring: '#c4b5fd' }, { bg: '#ffedd5', text: '#c2410c', ring: '#fdba74' }
]
const monthNames = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม']
const shortMonths = ['มค','กพ','มีค','เมย','พค','มิย','กค','สค','กย','ตค','พย','ธค']
const dayNames = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์']
const shiftNames: Record<Shift, string> = { morning: 'เช้า', afternoon: 'บ่าย', night: 'ดึก' }
const tags = ['วันหยุด','ลาพักร้อน','เวรนอกเวลา','OPD นอก','กุดชุม','ผ่าตัด','OFF','ประชุม']
const legacyTagAliases: Record<string,string> = { 'วันหยุดนักขัตฤกษ์':'วันหยุด','วันหยุดชดเชย':'วันหยุด','วันหยุดพิเศษ':'วันหยุด','ลา':'ลาพักร้อน','นาผ่าตัด':'ผ่าตัด' }
const noteTagColors = [
  { id: 'rose', label: 'ชมพู', bg: '#fff1f2', text: '#be123c', border: '#fecdd3' },
  { id: 'amber', label: 'เหลือง', bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
  { id: 'violet', label: 'ม่วง', bg: '#f5f3ff', text: '#6d28d9', border: '#ddd6fe' },
  { id: 'blue', label: 'ฟ้า', bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  { id: 'green', label: 'เขียว', bg: '#f0fdf4', text: '#15803d', border: '#bbf7d0' }
]
const defaultNoteTags: NoteTag[] = tags.map(name => ({ name, color: name.includes('หยุด') ? 'rose' : name.includes('ลา') ? 'amber' : name.includes('เวร') ? 'violet' : 'blue' }))
const holidayNoteTags = ['วันหยุดนักขัตฤกษ์','วันหยุดชดเชย','วันหยุดพิเศษ']
const migrationCode = `// จัดทำโดย นพ.ณัฐวุฒิ ชคัตตรัย\n${latestGasCode.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/[ \t]+\/\/.*$/gm, '').replace(/\n\s*\n\s*\n/g, '\n\n').trim()}`
function noteTone(note: string) {
  if (holidayNoteTags.some(tag => note.includes(tag))) return 'note-tone-holiday'
  if (note.includes('ลา')) return 'note-tone-leave'
  if (note.includes('OFF')) return 'note-tone-off'
  if (note.includes('ประชุม')) return 'note-tone-meeting'
  if (note.includes('OPD') || note.includes('กุดชุม') || note.includes('ผ่าตัด')) return 'note-tone-duty'
  return ''
}
function splitTaggedNote(note: string, noteTags: NoteTag[]) {
  const selected: string[] = []
  let detail = note
  const candidates = [...noteTags].sort((a,b) => b.name.length - a.name.length)
  while (detail) {
    const tag = candidates.find(item => detail === item.name || detail.startsWith(`${item.name} · `))
    if (!tag) break
    selected.push(tag.name)
    detail = detail === tag.name ? '' : detail.slice(tag.name.length + 3)
  }
  return { tags: selected, detail }
}
function composeTaggedNote(tags: string[], detail: string) { return [...tags, detail].filter(Boolean).join(' · ') }
function normalizeLegacyNote(note: string) { return note.split(' · ').map(part => legacyTagAliases[part] || part).join(' · ') }
const keyFor = (year: number, month: number) => `${year}-${String(month + 1).padStart(2,'0')}`
const dayCount = (yearBE: number, month: number) => new Date(yearBE - 543, month + 1, 0).getDate()
function makeDays(year: number, month: number): Day[] { return Array.from({ length: dayCount(year, month) }, (_, i) => ({ date: `${year}-${String(month + 1).padStart(2,'0')}-${String(i + 1).padStart(2,'0')}`, shifts: { morning: '', afternoon: '', night: '' }, note: '' })) }
function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE) || '{}')
    if (saved.schedules) saved.schedules = Object.fromEntries(Object.entries(saved.schedules).map(([key, list]: [string, any]) => [key, Array.isArray(list) ? list.map(day => ({ ...day, note: normalizeLegacyNote(day.note || '') })) : list]))
    return saved
  } catch { return {} }
}
function readNoteTags(): NoteTag[] {
  const saved = readSaved().noteTags
  if (!Array.isArray(saved)) return defaultNoteTags
  const normalized = saved.filter((item: any) => item && typeof item.name === 'string').map((item: NoteTag) => ({ ...item, name: legacyTagAliases[item.name] || item.name }))
  const unique = normalized.filter((item: NoteTag, index: number, list: NoteTag[]) => list.findIndex(tag => tag.name === item.name) === index)
  return unique.length ? unique : defaultNoteTags
}
function requestSheetJsonp(url: string, params: Record<string, string>): Promise<any> {
  return new Promise((resolve, reject) => {
    const endpoint = new URL(url)
    Object.entries(params).forEach(([key, value]) => endpoint.searchParams.set(key, value))
    const callback = `__dutyScheduleSheet_${Date.now()}_${Math.random().toString(36).slice(2)}`
    endpoint.searchParams.set('callback', callback)
    const script = document.createElement('script')
    let finished = false
    const cleanup = () => { window.clearTimeout(timer); script.remove(); delete (window as any)[callback] }
    const timer = window.setTimeout(() => { if (!finished) { finished = true; cleanup(); reject(new Error('หมดเวลารอคำตอบจาก Google Apps Script')) } }, 20000)
    ;(window as any)[callback] = (data: any) => { if (finished) return; finished = true; cleanup(); if (data?.ok === false) reject(new Error(data.error || 'Google Apps Script แจ้งข้อผิดพลาด')); else resolve(data) }
    script.onerror = () => { if (finished) return; finished = true; cleanup(); reject(new Error('โหลดคำตอบจาก Google Apps Script ไม่สำเร็จ')) }
    script.src = endpoint.toString()
    document.head.appendChild(script)
  })
}
function offlineHolidays(yearBE: number): Holidays {
  const y = yearBE - 543
  const fixed: [string,string][] = [['01-01','วันขึ้นปีใหม่'], ...(y === 2026 ? [['01-02','วันหยุดราชการกรณีพิเศษ'] as [string,string]] : []), ['04-06','วันจักรี'],['04-13','วันสงกรานต์'],['04-14','วันสงกรานต์'],['04-15','วันสงกรานต์'],['05-04','วันฉัตรมงคล'],['06-03','วันเฉลิมพระชนมพรรษาสมเด็จพระนางเจ้าฯ'],['07-28','วันเฉลิมพระชนมพรรษาพระบาทสมเด็จพระเจ้าอยู่หัว'],['08-12','วันแม่แห่งชาติ'],['10-13','วันนวมินทรมหาราช'],['10-23','วันปิยมหาราช'],['12-05','วันพ่อแห่งชาติ'],['12-10','วันรัฐธรรมนูญ'], ...(y === 2026 ? [['12-16','วันหยุดราชการกรณีพิเศษ'] as [string,string]] : []), ['12-31','วันสิ้นปี']]
  const result: Holidays = {}
  const keyOf = (date: Date) => `${date.getFullYear()+543}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
  for (const [md, name] of fixed) { const d = new Date(`${y}-${md}T12:00:00`); result[keyOf(d)] = name; if (d.getDay() === 0 || d.getDay() === 6) { const next = new Date(d); next.setDate(d.getDate() + (d.getDay() === 6 ? 2 : 1)); result[keyOf(next)] = `${name} (ชดเชย)` } }
  // Nager.Date is the primary source; this is an offline fallback for common fixed dates.
  return result
}
function dateInfo(date: string) { const [year, month, day] = date.split('-').map(Number); const d = new Date(year > 2400 ? year - 543 : year, month - 1, day, 12); return { day: d.getDate(), weekDay: d.getDay(), weekend: d.getDay() === 0 || d.getDay() === 6 } }

export default function App() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [isInstalled, setIsInstalled] = useState(() => window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  const now = new Date()
  const [month, setMonth] = useState(now.getMonth())
  const [year, setYear] = useState(now.getFullYear() + 543)
  const [doctors, setDoctors] = useState<Doctor[]>(() => readSaved().doctors || [{ id: 'doc-1', name: 'ณัฐวุฒิ', color: colors[0].bg }])
  const [selected, setSelected] = useState('doc-1')
  const [rate, setRate] = useState<number>(() => readSaved().rate || 1200)
  const [noteTags, setNoteTags] = useState<NoteTag[]>(readNoteTags)
  const [newTagName, setNewTagName] = useState('')
  const [newTagColor, setNewTagColor] = useState('blue')
  const [tagPickerDate, setTagPickerDate] = useState<string|null>(null)
  const [gasUrl, setGasUrl] = useState<string>(() => localStorage.getItem('consult-ent-gas') || import.meta.env.VITE_GAS_URL || '')
  const [sheetRequestUrl, setSheetRequestUrl] = useState<string>(() => localStorage.getItem('consult-ent-gas') || import.meta.env.VITE_GAS_URL || '')
  const [sheetMetadataRefresh, setSheetMetadataRefresh] = useState(0)
  const [sheetName, setSheetName] = useState(() => localStorage.getItem('consult-ent-sheet-name') || '')
  const [sheetInfoStatus, setSheetInfoStatus] = useState<'loading'|'ready'|'unavailable'>(() => localStorage.getItem('consult-ent-sheet-name') ? 'ready' : 'loading')
  const [allShifts, setAllShifts] = useState<Record<string, Day[]>>(() => readSaved().schedules || {})
  const [days, setDays] = useState<Day[]>(() => readSaved().schedules?.[keyFor(now.getFullYear()+543, now.getMonth())] || makeDays(now.getFullYear()+543, now.getMonth()))
  const [holidays, setHolidays] = useState<Holidays>({})
  const [customHolidays, setCustomHolidays] = useState<Holidays>(() => readSaved().customHolidays || {})
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [migrationOpen, setMigrationOpen] = useState(false)
  const [doctorName, setDoctorName] = useState('')
  const [busy, setBusy] = useState('')
  const [openMenu, setOpenMenu] = useState<'shift'|'sheet'|'export'|null>(null)
  const [showBackToTop, setShowBackToTop] = useState(false)
  const [toast, setToast] = useState('')
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('consult-ent-dark-mode') === 'true')
  const captureRef = useRef<HTMLDivElement>(null)
  const currentKey = keyFor(year, month)

  useEffect(() => { const cached = allShifts[currentKey]; setDays(cached || makeDays(year, month)) }, [currentKey])
  useEffect(() => {
    const next = { ...allShifts, [currentKey]: days }
    setAllShifts(next)
    localStorage.setItem(STORAGE, JSON.stringify({ schedules: next, doctors, rate, customHolidays, noteTags }))
  }, [days])
  useEffect(() => { localStorage.setItem(STORAGE, JSON.stringify({ schedules: allShifts, doctors, rate, customHolidays, noteTags })) }, [allShifts, doctors, rate, customHolidays, noteTags])
  useEffect(() => { if (doctors.length && !doctors.some(doc => doc.id === selected)) setSelected(doctors[0].id) }, [doctors, selected])
  useEffect(() => { document.documentElement.classList.toggle('dark-mode', darkMode); localStorage.setItem('consult-ent-dark-mode', String(darkMode)) }, [darkMode])
  useEffect(() => {
    const onPrompt = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPromptEvent) }
    const onInstalled = () => { setIsInstalled(true); setInstallPrompt(null); setToast('ติดตั้งแอปแล้ว') }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled) }
  }, [])

  async function installApp() {
    if (!installPrompt) return
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === 'accepted') setIsInstalled(true)
    setInstallPrompt(null)
  }
  useEffect(() => {
    const closeOnOutside = (event: PointerEvent) => { if (!(event.target as Element | null)?.closest('.quick-actions, .action-menu')) setOpenMenu(null) }
    document.addEventListener('pointerdown', closeOnOutside)
    return () => document.removeEventListener('pointerdown', closeOnOutside)
  }, [])
  useEffect(() => {
    let live = true
    if (!sheetRequestUrl.trim()) { setSheetName(''); setSheetInfoStatus('unavailable'); return () => { live = false } }
    if (!sheetName) setSheetInfoStatus('loading')
    requestSheetJsonp(sheetRequestUrl.trim(), { meta: '1' }).then(data => {
      if (!live) return
      if (typeof data?.spreadsheetName === 'string') { setSheetName(data.spreadsheetName); setSheetInfoStatus('ready'); localStorage.setItem('consult-ent-sheet-name', data.spreadsheetName) }
      else setSheetInfoStatus('unavailable')
    }).catch(() => { if (live) setSheetInfoStatus('unavailable') })
    return () => { live = false }
  }, [sheetRequestUrl, sheetMetadataRefresh])
  useEffect(() => {
    let live = true; const cached = localStorage.getItem(`holidays-${year}`)
    if (cached) { try { setHolidays(JSON.parse(cached)) } catch { /* ignore invalid cache */ } }
    fetch(`https://date.nager.at/api/v3/PublicHolidays/${year - 543}/TH`).then(r => { if (!r.ok) throw new Error('Holiday request failed'); return r.json() }).then((items: { date: string; localName?: string; name?: string }[]) => {
      if (!live) return; const mapped: Holidays = {}; items.forEach(item => { const [y,m,d] = item.date.split('-'); mapped[`${Number(y)+543}-${m}-${d}`] = item.localName || item.name || 'วันหยุดนักขัตฤกษ์' });
      const cachedMap = cached ? (() => { try { return JSON.parse(cached) as Holidays } catch { return {} } })() : {}
      const fallback = offlineHolidays(year)
      const combined = { ...fallback, ...cachedMap, ...mapped }
      setHolidays(combined); localStorage.setItem(`holidays-${year}`, JSON.stringify(combined))
    }).catch(() => { if (!live) return; const cachedMap = cached ? (() => { try { return JSON.parse(cached) as Holidays } catch { return {} } })() : {}; setHolidays({ ...offlineHolidays(year), ...cachedMap }) })
    return () => { live = false }
  }, [year])
  useEffect(() => { if (toast) { const timer = setTimeout(() => setToast(''), 2800); return () => clearTimeout(timer) } }, [toast])
  useEffect(() => {
    const updateBackToTop = () => setShowBackToTop(window.scrollY > 280)
    window.addEventListener('scroll', updateBackToTop, { passive: true })
    updateBackToTop()
    return () => window.removeEventListener('scroll', updateBackToTop)
  }, [])

  const activeDoctor = doctors.find(d => d.id === selected) || doctors[0]
  const totals = useMemo(() => doctors.map(doc => {
    const count = { morning: 0, afternoon: 0, night: 0 }
    days.forEach(day => (Object.keys(count) as Shift[]).forEach(shift => { if (day.shifts[shift] === doc.id) count[shift]++ }))
    return { ...doc, count, total: count.morning + count.afternoon + count.night, amount: (count.morning + count.afternoon + count.night) * (Number(rate) || 0) }
  }).filter(doc => doc.total > 0), [doctors, days, rate])

  function updateDay(index: number, change: Partial<Omit<Day, 'shifts'>> & { shifts?: Partial<Record<Shift, string>> }) { setDays(old => old.map((day, i) => i === index ? { ...day, ...change, shifts: change.shifts ? { ...day.shifts, ...change.shifts } : day.shifts } : day)) }
  function toggleNoteTag(index: number, tag: string) { const current = splitTaggedNote(days[index].note, noteTags); const selected = current.tags.includes(tag) ? current.tags.filter(item => item !== tag) : [...current.tags, tag]; updateDay(index, { note: composeTaggedNote(selected, current.detail) }) }
  function addNoteTag() { const name = newTagName.trim(); if (!name) return; if (noteTags.some(tag => tag.name === name)) { setToast('มีแท็กนี้แล้ว'); return } setNoteTags(old => [...old, { name, color: newTagColor }]); setNewTagName(''); setToast('เพิ่มแท็กแล้ว') }
  function removeNoteTag(name: string) { setNoteTags(old => old.filter(tag => tag.name !== name)); setToast('ลบแท็กแล้ว') }
  function setNoteTagColor(name: string, color: string) { setNoteTags(old => old.map(tag => tag.name === name ? { ...tag, color } : tag)) }
  function tagTheme(colorId: string) { return noteTagColors.find(color => color.id === colorId) || noteTagColors[3] }
  function toggleShift(index: number, shift: Shift) { if (!activeDoctor) return; const current = days[index].shifts[shift]; updateDay(index, { shifts: { [shift]: current === activeDoctor.id ? '' : activeDoctor.id } }) }
  function assignShifts(type: 'weekday' | 'holiday') {
    setDays(old => old.map(day => {
      const { weekend } = dateInfo(day.date)
      const isHoliday = weekend || Boolean(customHolidays[day.date] || holidays[day.date] || holidayNoteTags.some(tag => day.note.includes(tag)))
      if (type === 'weekday' ? isHoliday : !isHoliday) return day
      return { ...day, shifts: type === 'weekday'
        ? { ...day.shifts, afternoon: day.shifts.afternoon || selected, night: day.shifts.night || selected }
        : { morning: day.shifts.morning || selected, afternoon: day.shifts.afternoon || selected, night: day.shifts.night || selected } }
    }))
    setToast(type === 'weekday' ? 'ลงเวรวันธรรมดาเรียบร้อย' : 'ลงเวรวันหยุดเรียบร้อย')
  }
  function clearMonth() { if (!confirm(`ล้างเวร หมายเหตุ และวันหยุดที่เพิ่มเองของเดือน${monthNames[month]} ${year} ทั้งหมดหรือไม่?`)) return; setDays(makeDays(year, month)); const monthPrefix = `${keyFor(year, month)}-`; setCustomHolidays(old => Object.fromEntries(Object.entries(old).filter(([date]) => !date.startsWith(monthPrefix)))); setToast('ล้างเวรและหมายเหตุของเดือนนี้แล้ว') }
  function addDoctor() { const name = doctorName.trim(); if (!name) return; const doctor = { id: `doc-${Date.now()}`, name, color: colors[doctors.length % colors.length].bg }; setDoctors([...doctors, doctor]); setSelected(doctor.id); setDoctorName('') }
  function removeDoctor(id: string) { if (doctors.length <= 1) { setToast('ต้องมีรายชื่อแพทย์อย่างน้อย 1 คน'); return } const target = doctors.find(d => d.id === id); if (!confirm(`ลบรายชื่อ ${target?.name} และเวรที่เกี่ยวข้องทั้งหมดหรือไม่?`)) return; const clean = (list: Day[]) => list.map(day => ({ ...day, shifts: Object.fromEntries(Object.entries(day.shifts).map(([key, value]) => [key, value === id ? '' : value])) as Day['shifts'] })); setDoctors(doctors.filter(d => d.id !== id)); setDays(clean(days)); setAllShifts(old => Object.fromEntries(Object.entries(old).map(([key, list]) => [key, clean(list)]))); if (selected === id) setSelected(doctors.find(d => d.id !== id)?.id || '') }
  function saveSettings() { const nextUrl = gasUrl.trim(); const previousUrl = localStorage.getItem('consult-ent-gas') || import.meta.env.VITE_GAS_URL || ''; if (nextUrl !== previousUrl) { setSheetName(''); localStorage.removeItem('consult-ent-sheet-name') } localStorage.setItem('consult-ent-gas', nextUrl); setSheetRequestUrl(nextUrl); setSheetInfoStatus(nextUrl ? 'loading' : 'unavailable'); setSheetMetadataRefresh(value => value + 1); setSettingsOpen(false); setToast('บันทึกการตั้งค่าแล้ว') }
  async function copyMigrationCode() { try { await navigator.clipboard.writeText(migrationCode); setToast('คัดลอก Code.gs แล้ว') } catch { setToast('คัดลอกไม่สำเร็จ กรุณาเลือกและคัดลอกโค้ด') } }
  async function pullSheet() {
    if (!gasUrl.trim()) { setToast('กรุณาใส่ Google Apps Script URL ใน Settings'); setSettingsOpen(true); return }
    setBusy('pull'); try { const data = await requestSheetJsonp(gasUrl.trim(), { month: String(month), year: String(year) });
      if (typeof data?.spreadsheetName === 'string') { setSheetName(data.spreadsheetName); setSheetInfoStatus('ready'); localStorage.setItem('consult-ent-sheet-name', data.spreadsheetName) }
      else if (!sheetName) setSheetInfoStatus('unavailable')
      const rawDoctors = data.doctors || data.data?.doctors
      const importedDoctors: Doctor[] = Array.isArray(rawDoctors) && rawDoctors.length ? rawDoctors.map((d: any, i: number) => typeof d === 'string' ? { id: `doc-${i+1}`, name: d, color: colors[i % colors.length].bg } : { id: d.id || `doc-${i+1}`, name: d.name, color: d.color || colors[i % colors.length].bg }) : doctors
      if (importedDoctors !== doctors) setDoctors(importedDoctors)
      const raw = data.shifts || data.schedule || data.days || data.data?.shifts || data.data || []
      if (Array.isArray(raw)) { const next = makeDays(year, month); raw.forEach((source: any, i: number) => {
        // Older Sheets may return [date, AM, PM, night, note], while newer ones may include weekday.
        const row = Array.isArray(source) ? (source.length >= 6 ? { date: source[0], morning: source[2], afternoon: source[3], night: source[4], note: source[5] } : { date: source[0], morning: source[1], afternoon: source[2], night: source[3], note: source[4] }) : source
        const dateValue = row.day ?? row.date ?? row['วันที่']
        const dateParts = typeof dateValue === 'string' ? dateValue.split(/[\-/]/).map(Number) : []
        const dayNum = Number(row.day ?? (dateParts.length === 3 ? (dateParts[0] > 31 ? dateParts[2] : dateParts[0]) : dateValue || i+1))
        const idx = dayNum - 1; if (idx < 0 || idx >= next.length) return
        next[idx] = { ...next[idx], shifts: { morning: resolveDoctor(row.morning || row.เช้า || row.AM, importedDoctors), afternoon: resolveDoctor(row.afternoon || row.บ่าย || row.PM, importedDoctors), night: resolveDoctor(row.night || row.ดึก || row.Night, importedDoctors) }, note: row.note || row.notes || row.หมายเหตุ || '' }
      }); setDays(next) }
      setToast('ดึงข้อมูลจาก Sheet แล้ว')
    } catch (e) { setToast(`ดึงข้อมูลไม่สำเร็จ: ${e instanceof Error ? e.message : 'ตรวจสอบ URL'}`) } finally { setBusy('') }
  }
  function resolveDoctor(value: unknown, list: Doctor[]) { if (!value) return ''; const s = String(value); return list.find(d => d.id === s || d.name === s)?.id || s }
  async function pushSheet() {
    if (!gasUrl.trim()) { setToast('กรุณาใส่ Google Apps Script URL ใน Settings'); setSettingsOpen(true); return }
    setBusy('push'); try {
      const response = await fetch(gasUrl.trim(), { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ month, year, shifts: days, doctors, ratePerShift: Number(rate) || 0 }) })
      // Apps Script commonly redirects its response to script.googleusercontent.com.
      // In no-cors mode the browser hides that response, so we can confirm dispatch only.
      if (response.type === 'opaque') setToast('ส่งคำขอไปยัง Sheet แล้ว · กรุณาตรวจข้อมูลใน Google Sheet เพื่อยืนยัน')
      else if (!response.ok) throw new Error(`HTTP ${response.status}`)
      else setToast('ส่งข้อมูลไปยัง Sheet แล้ว')
    } catch (e) { setToast(`ส่งคำขอไม่สำเร็จ: ${e instanceof Error ? e.message : 'ตรวจสอบ URL และการเชื่อมต่อ'}`) } finally { setBusy('') }
  }
  function exportExcel() {
    const rows: (string|number)[][] = [['วันที่','วัน','เช้า','บ่าย','ดึก','หมายเหตุ'], ...days.map(day => { const info = dateInfo(day.date); const holiday = customHolidays[day.date] || holidays[day.date]; return [info.day, dayNames[info.weekDay], doctorLabel(day.shifts.morning), doctorLabel(day.shifts.afternoon), doctorLabel(day.shifts.night), `${holiday ? holiday + ' · ' : ''}${day.note}`] })]
    rows.push([], ['สรุปค่าตอบแทนเวร'], ['แพทย์','เช้า','บ่าย','ดึก','รวมเวร','เรต/เวร','รวมเงิน'])
    doctors.forEach(doc => { const r = rows.length + 1; rows.push([doc.name, { f: `COUNTIF(C2:C${days.length+1},A${r})` } as any, { f: `COUNTIF(D2:D${days.length+1},A${r})` } as any, { f: `COUNTIF(E2:E${days.length+1},A${r})` } as any, { f: `SUM(B${r}:D${r})` } as any, Number(rate)||0, { f: `E${r}*F${r}` } as any]) })
    const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = [{ wch: 9 },{ wch: 15 },{ wch: 18 },{ wch: 18 },{ wch: 18 },{ wch: 34 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'ตารางเวร'); XLSX.writeFile(wb, `ตารางเวร_${shortMonths[month]}_${String(year).slice(-2)}.xlsx`); setToast('ดาวน์โหลด Excel แล้ว')
  }
  function doctorLabel(id: string) { return doctors.find(doc => doc.id === id)?.name || id }
  async function exportImage() { if (!captureRef.current) return; setBusy('image'); const capture = captureRef.current; const scroll = capture.querySelector<HTMLElement>('.table-scroll'); const oldWidth = capture.style.width; const oldOverflow = scroll?.style.overflow; capture.classList.add('is-exporting'); try { capture.style.width = `${Math.max(capture.scrollWidth, 840)}px`; if (scroll) scroll.style.overflow = 'visible'; const data = await toPng(capture, { pixelRatio: 2, backgroundColor: darkMode ? '#0b1220' : '#f8fafc', cacheBust: true }); const a = document.createElement('a'); a.download = `ตารางเวร_${shortMonths[month]}_${String(year).slice(-2)}.png`; a.href = data; a.click(); setToast('บันทึกภาพตารางแล้ว') } catch { setToast('สร้างภาพไม่สำเร็จ กรุณาลองอีกครั้ง') } finally { capture.classList.remove('is-exporting'); capture.style.width = oldWidth; if (scroll) scroll.style.overflow = oldOverflow || ''; setBusy('') } }
  function shiftControl(day: Day, index: number, shift: Shift) { const assigned = doctors.find(d => d.id === day.shifts[shift]); return <div className="shift-control" key={shift}>
    <button type="button" onClick={() => toggleShift(index, shift)} className={`shift-pill ${assigned ? 'is-set' : ''}`} style={assigned ? { background: assigned.color, color: colors.find(c => c.bg === assigned.color)?.text || '#075985', borderColor: colors.find(c => c.bg === assigned.color)?.ring || '#bae6fd' } : undefined} title={`${shiftNames[shift]}: ${assigned?.name || 'แตะเพื่อลงเวร'}`}>
      {assigned ? <><span className="assigned-dot" style={{ background: colors.find(c => c.bg === assigned.color)?.text }} />{assigned.name}<span className="pill-remove" aria-hidden>×</span></> : <><span className="plus-mini">+</span><span>{shiftNames[shift]}</span></>}
    </button>
    <select aria-label={`เลือกแพทย์เวร${shiftNames[shift]}`} value={day.shifts[shift]} onChange={e => updateDay(index, { shifts: { [shift]: e.target.value } })}>
      <option value="">—</option>{doctors.map(doc => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
    </select>
  </div> }

  return <div className="app-shell">
    <header className="topbar no-capture"><div className="topbar-inner">
      <div className="brand"><div className="brand-icon"><Stethoscope size={19}/></div><div><div className="brand-title">โปรแกรมจัดตารางเวรประจำเดือน</div><div className="brand-subtitle" role="status" aria-live="polite" title="สถานะการเชื่อมต่อ Google Sheet"><span className="brand-sheet-name">เชื่อมต่อกับ Sheet: {sheetRequestUrl.trim() && sheetName ? sheetName : sheetRequestUrl.trim() ? sheetInfoStatus === 'loading' ? 'กำลังอ่านชื่อไฟล์…' : 'อ่านชื่อไฟล์ไม่ได้' : 'ยังไม่ได้เชื่อมต่อ'}</span></div></div></div>
      <div className="header-actions">{installPrompt && !isInstalled && <button className="icon-button" type="button" onClick={() => void installApp()} title="ติดตั้งแอปลงอุปกรณ์" aria-label="ติดตั้งแอปลงอุปกรณ์"><Smartphone size={18} aria-hidden="true"/></button>}<button className="icon-button" onClick={() => setMigrationOpen(true)} title="ย้ายไปใช้ Google Sheet ใหม่" aria-label="ขั้นตอนย้าย Google Sheet"><FileSpreadsheet size={18} aria-hidden="true"/></button><button className="icon-button" type="button" onClick={() => setDarkMode(value => !value)} title={darkMode ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'} aria-label={darkMode ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'} aria-pressed={darkMode}>{darkMode ? <Sun size={20} aria-hidden="true"/> : <Moon size={20} aria-hidden="true"/>}</button><button className="icon-button" onClick={() => setSettingsOpen(true)} title="ตั้งค่า" aria-label="เปิดตั้งค่า"><Settings2 size={18} aria-hidden="true"/></button></div>
    </div></header>
    <main className="main-content">
      <section className={`planner-bar no-capture ${openMenu==='shift'?'shift-menu-open':''}`}>
        <h1 className="planner-title">ตารางเวรประจำเดือน</h1>
        <div className="date-picker"><div className="select-wrap month-select"><select value={month} onChange={e => setMonth(Number(e.target.value))}>{monthNames.map((name,i) => <option value={i} key={name}>{name}</option>)}</select><ChevronDown size={15}/></div><div className="select-wrap year-select"><select value={year} onChange={e => setYear(Number(e.target.value))}>{Array.from({length: 9},(_,i)=>now.getFullYear()+543-3+i).map(y=><option key={y} value={y}>{y}</option>)}</select><ChevronDown size={15}/></div></div>
        <div className="bar-divider"/><div className="doctor-selector"><span className="selector-caption">กำลังจัดเวรให้</span><div className="select-wrap doctor-select"><span className="doctor-color" style={{background: activeDoctor?.color}}/><select value={selected} onChange={e => setSelected(e.target.value)}>{doctors.map(doc=><option value={doc.id} key={doc.id}>{doc.name}</option>)}</select><ChevronDown size={15}/></div></div>
      </section>
      <section className="planner-toolbar no-capture"><div className="toolbar-actions"><details className="quick-actions" open={openMenu==='shift'}><summary className="button button-outline" aria-label="เมนูลงเวร" onClick={e=>{e.preventDefault();setOpenMenu(openMenu==='shift'?null:'shift')}}><Menu size={17}/> เมนูลงเวร <ChevronDown size={15}/></summary><div className="quick-actions-panel"><button className="button button-soft" onClick={()=>{setOpenMenu(null);assignShifts('weekday')}}><CalendarDays size={17} aria-hidden="true"/> ลงเวรวันธรรมดา</button><button className="button button-holiday" onClick={()=>{setOpenMenu(null);assignShifts('holiday')}}><Sparkles size={17} aria-hidden="true"/> ลงเวรวันหยุด</button></div></details><div className="toolbar-menus"><details className="action-menu" open={openMenu==='sheet'}><summary className="button button-outline" onClick={e=>{e.preventDefault();setOpenMenu(openMenu==='sheet'?null:'sheet')}}><Menu size={16} aria-hidden="true"/> Sheet <ChevronDown className="more-actions-chevron" size={16} aria-hidden="true"/></summary><div className="more-actions-panel"><button className="button button-outline" onClick={()=>{setOpenMenu(null);void pullSheet()}} disabled={!!busy}><CloudDownload size={17}/>{busy==='pull'?'กำลังดึง…':'ดึงข้อมูลจาก Sheet'}</button><button className="button button-outline" onClick={()=>{setOpenMenu(null);void pushSheet()}} disabled={!!busy}><CloudUpload size={17}/>{busy==='push'?'กำลังบันทึก…':'บันทึกลง Sheet'}</button></div></details><details className="action-menu" open={openMenu==='export'}><summary className="button button-outline" onClick={e=>{e.preventDefault();setOpenMenu(openMenu==='export'?null:'export')}}><Menu size={16} aria-hidden="true"/> ส่งออก <ChevronDown className="more-actions-chevron" size={16} aria-hidden="true"/></summary><div className="more-actions-panel"><button className="button button-primary" onClick={()=>{setOpenMenu(null);exportExcel()}}><Download size={17}/> Excel</button><button className="button button-primary" onClick={()=>{setOpenMenu(null);void exportImage()}} disabled={!!busy}><FileImage size={17}/>{busy==='image'?'กำลังสร้าง…':'บันทึกภาพ'}</button></div></details></div><button className="button button-danger clear-screen-button" onClick={clearMonth}><Trash2 size={17} aria-hidden="true"/> ล้างหน้าจอ</button></div></section>
      <div className="section-toolbar no-capture"><div className="table-day-count">{days.length} วัน</div></div>
      <div ref={captureRef} className="capture-area">
        <div className="table-card"><div className="table-scroll"><table className="roster-table"><thead><tr><th className="date-head">วันที่</th><th className="weekday-head">วัน</th><th><span className="head-marker morning-marker"/>เช้า</th><th><span className="head-marker afternoon-marker"/>บ่าย</th><th><span className="head-marker night-marker"/>ดึก</th><th className="note-head">หมายเหตุ</th></tr></thead><tbody>{days.map((day,index)=>{const info=dateInfo(day.date), holiday=customHolidays[day.date] || holidays[day.date], holidayNote=holidayNoteTags.some(tag=>day.note.includes(tag)), noteData=splitTaggedNote(day.note,noteTags), activeTags=noteTags.filter(tag=>noteData.tags.includes(tag.name)); return <tr key={day.date} className={`${holiday || holidayNote?'holiday-row':info.weekend?'weekend-row':''}`}><td className="date-cell"><span className="date-number">{String(info.day).padStart(2,'0')}</span><span className="date-month">/{String(month+1).padStart(2,'0')}</span></td><td className={`weekday-cell ${info.weekend?'weekend-text':''}`}>{dayNames[info.weekDay]}</td><td>{shiftControl(day,index,'morning')}</td><td>{shiftControl(day,index,'afternoon')}</td><td>{shiftControl(day,index,'night')}</td><td className="note-cell"><div className={`note-content ${noteTone(day.note)}`}>{holiday && <span className="holiday-tag">{holiday}</span>}<div className="note-input-wrap"><div className="note-tag-chips">{activeTags.map(tag=>{const theme=tagTheme(tag.color);return <span className="note-tag-chip" key={tag.name} style={{background:theme.bg,color:theme.text,borderColor:theme.border}}>{tag.name}</span>})}</div><button type="button" className="note-tag-picker-trigger no-capture" aria-label={`เลือกแท็กหมายเหตุวันที่ ${info.day}`} onClick={()=>setTagPickerDate(day.date)}>{activeTags.length?"＋ เพิ่มแท็ก":"＋ เลือกแท็ก"}</button><input aria-label={`รายละเอียดหมายเหตุวันที่ ${info.day}`} value={noteData.detail} onChange={e=>updateDay(index,{note:composeTaggedNote(noteData.tags,e.target.value)})} placeholder={activeTags.length?"พิมพ์รายละเอียด…":"เลือกแท็กหรือพิมพ์รายละเอียด…"}/></div></div></td></tr>})}</tbody></table></div><div className="table-foot"><span><i className="legend-swatch holiday-swatch"/>วันหยุดนักขัตฤกษ์</span><span><i className="legend-swatch weekend-swatch"/>เสาร์–อาทิตย์</span><span className="foot-hint">เลื่อนตารางไปด้านข้างเพื่อดูทุกเวร · แตะช่องเพื่อเพิ่ม / ลบเวร</span></div></div>
        <div className="capture-summary"><h3>สรุปค่าตอบแทนเวร</h3><div className="capture-summary-grid">{totals.map(doc=><div className="capture-total" key={doc.id}><b>{doc.name}</b><span>เช้า {doc.count.morning} · บ่าย {doc.count.afternoon} · ดึก {doc.count.night}</span><strong>฿{doc.amount.toLocaleString('th-TH')}</strong></div>)}</div></div>
        <div className="capture-footer">จัดทำโดย นพ.ณัฐวุฒิ ชคัตตรัย <span>•</span> ระบบจัดตารางเวรและสรุปค่าตอบแทน <span>•</span> ปี พ.ศ. {year}</div>
      </div>
      <section className={`summary-wrap ${totals.length > 1 ? 'multi' : ''} no-capture`} aria-label="สรุปยอดเวรที่ตรึงไว้ด้านล่าง">
        <div className="summary-compact-title"><strong>สรุปยอดเวร</strong><span>เรต ฿{(Number(rate)||0).toLocaleString('th-TH')} / เวร</span></div>
        <div className="summary-strip">{totals.length ? totals.map(doc=><div className="summary-strip-item" key={doc.id}><strong className="summary-strip-doctor"><i className="summary-strip-dot" style={{background:doc.color}}/>{doc.name}</strong><b className="summary-strip-total">{doc.total}<small> เวร</small></b><span className="summary-strip-counts">เช้า {doc.count.morning} · บ่าย {doc.count.afternoon} · ดึก {doc.count.night}</span><strong className="summary-strip-amount">฿{doc.amount.toLocaleString('th-TH')}</strong></div>) : <span className="summary-strip-empty">ยังไม่มีเวรในเดือนนี้</span>}</div>
      </section>
    </main>
    {tagPickerDate && (() => { const dayIndex=days.findIndex(day=>day.date===tagPickerDate); const selectedTags=dayIndex>=0 ? splitTaggedNote(days[dayIndex].note,noteTags).tags : []; return <div className="modal-backdrop no-capture" onMouseDown={e=>{if(e.target===e.currentTarget)setTagPickerDate(null)}}><section className="settings-modal tag-picker-modal" role="dialog" aria-modal="true" aria-labelledby="tag-picker-title"><div className="modal-header"><div><h2 id="tag-picker-title">เลือกแท็กหมายเหตุ</h2><small>เลือกได้หลายแท็ก แล้วพิมพ์รายละเอียดในช่องหมายเหตุ</small></div><button className="icon-button" aria-label="ปิดตัวเลือกแท็ก" onClick={()=>setTagPickerDate(null)}><X size={18}/></button></div><div className="tag-picker-options">{noteTags.map(tag=>{const theme=tagTheme(tag.color);return <label className="tag-picker-option" key={tag.name}><input type="checkbox" checked={selectedTags.includes(tag.name)} onChange={()=>dayIndex>=0&&toggleNoteTag(dayIndex,tag.name)}/><span className="note-tag-preview" style={{background:theme.bg,color:theme.text,borderColor:theme.border}}><Tag size={14}/>{tag.name}</span></label>})}</div><div className="modal-footer"><button className="button button-primary" onClick={()=>setTagPickerDate(null)}>เสร็จแล้ว</button></div></section></div> })()}
    {migrationOpen && <div className="modal-backdrop no-capture" onMouseDown={e=>{if(e.target===e.currentTarget)setMigrationOpen(false)}}><section className="settings-modal migration-modal" role="dialog" aria-modal="true" aria-labelledby="migration-title"><div className="modal-header"><div><h2 id="migration-title">ย้ายไปใช้ Sheet ใหม่</h2><small>ทำตามขั้นตอน แล้วนำ URL ใหม่มาตั้งค่าในแอป</small></div><button className="icon-button" aria-label="ปิดขั้นตอนย้าย Sheet" onClick={()=>setMigrationOpen(false)}><X size={18}/></button></div><div className="settings-body"><ol className="migration-steps"><li>สร้างหรือเปิด Google Sheet ปลายทาง</li><li>ไปที่ <b>ส่วนขยาย → Apps Script</b> แล้วแทนโค้ดเดิมด้วย Code.gs ด้านล่าง</li><li>บันทึก แล้วเลือก <b>ทำให้ใช้งานได้ → การทำให้ใช้งานได้รายการใหม่ → เว็บแอป</b></li><li>กำหนดสิทธิ์: <b>เรียกใช้ในนามของฉัน</b> และ <b>ผู้ที่มีสิทธิ์เข้าถึง: ทุกคนที่มีบัญชี Google</b> (หรือเฉพาะผู้ใช้ในองค์กร หากใช้บัญชีองค์กร)</li><li>กดทำให้ใช้งานได้ ยืนยันสิทธิ์ที่ Google ขอ แล้วคัดลอก URL เว็บแอปที่ลงท้ายด้วย <b>/exec</b></li><li>เปิดตั้งค่าแอป วาง URL ใหม่ แล้วบันทึก</li></ol><p className="migration-help">ติดปัญหาเรื่องการเผยแพร่หรือสิทธิ์? <a href="https://developers.google.com/apps-script/guides/web" target="_blank" rel="noreferrer">คู่มือเว็บแอป Apps Script</a> · <a href="https://developers.google.com/apps-script/concepts/deployments" target="_blank" rel="noreferrer">การจัดการการเผยแพร่</a></p><details className="migration-code"><summary>ดู Code.gs ล่าสุด</summary><div className="migration-copy-row"><span>เวอร์ชันเดียวกับไฟล์ในแอป</span><button className="button button-primary" onClick={copyMigrationCode}><Copy size={15}/> คัดลอก Code.gs</button></div><textarea aria-label="Code.gs ล่าสุดสำหรับย้าย Sheet" readOnly value={migrationCode}/></details></div><div className="modal-footer"><button className="button button-primary" onClick={()=>setMigrationOpen(false)}>เรียบร้อย</button></div></section></div>}
    {settingsOpen && <div className="modal-backdrop no-capture" onMouseDown={e=>{if(e.target===e.currentTarget)setSettingsOpen(false)}}><section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title"><div className="modal-header"><div><span className="eyebrow">PREFERENCES</span><h2 id="settings-title">ตั้งค่าแอป</h2></div><button className="icon-button" aria-label="ปิดหน้าตั้งค่า" onClick={()=>setSettingsOpen(false)}><X size={18} aria-hidden="true"/></button></div><div className="settings-body"><label className="field-label">เรตค่าเวร <span>บาท / เวร</span><input className="text-input" type="number" min="0" value={rate} onChange={e=>setRate(Number(e.target.value))}/></label><label className="field-label">Google Apps Script Web App URL<input className="text-input" type="url" placeholder="https://script.google.com/macros/s/…/exec" value={gasUrl} onChange={e=>setGasUrl(e.target.value)}/><small>URL นี้เก็บไว้ใน LocalStorage ของอุปกรณ์</small></label><div className="doctor-manage"><div className="manage-title"><div><b>รายชื่อแพทย์</b><small>เพิ่มหรือลบผู้ร่วมจัดเวร</small></div><span>{doctors.length} คน</span></div><div className="doctor-list">{doctors.map(doc=><div className="doctor-row" key={doc.id}><span className="doctor-color large" style={{background:doc.color}}/><span>{doc.name}</span><button className="delete-doctor" title={`ลบ ${doc.name}`} aria-label={`ลบ ${doc.name}`} onClick={()=>removeDoctor(doc.id)}><Trash2 size={15} aria-hidden="true"/></button></div>)}</div><div className="add-doctor-row"><input className="text-input" placeholder="ชื่อแพทย์" aria-label="ชื่อแพทย์" value={doctorName} onChange={e=>setDoctorName(e.target.value)} onKeyDown={e=>e.key==='Enter'&&addDoctor()}/><button className="button button-primary" onClick={addDoctor}><Plus size={15}/> เพิ่ม</button></div></div><div className="tag-manage"><div className="manage-title"><div><b>แท็กหมายเหตุ</b><small>กด “＋ เลือกแท็ก” ในแต่ละวัน เลือกได้หลายรายการ · พิมพ์รายละเอียดเพิ่ม · เพิ่มแท็กด้านล่าง เปลี่ยนสีหรือลบได้</small></div><span>{noteTags.length} แท็ก</span></div><div className="note-tag-list">{noteTags.map(tag=>{const theme=tagTheme(tag.color);return <div className="note-tag-row" key={tag.name}><span className="note-tag-preview" style={{background:theme.bg,color:theme.text,borderColor:theme.border}}><Tag size={13}/>{tag.name}</span><select aria-label={`สีแท็ก ${tag.name}`} value={tag.color} onChange={e=>setNoteTagColor(tag.name,e.target.value)}>{noteTagColors.map(color=><option key={color.id} value={color.id}>{color.label}</option>)}</select><button className="delete-doctor" title={`ลบแท็ก ${tag.name}`} aria-label={`ลบแท็ก ${tag.name}`} onClick={()=>removeNoteTag(tag.name)}><Trash2 size={15}/></button></div>})}</div><div className="add-note-tag-row"><input className="text-input" aria-label="ชื่อแท็กใหม่" placeholder="ชื่อแท็กใหม่" value={newTagName} onChange={e=>setNewTagName(e.target.value)} onKeyDown={e=>e.key==='Enter'&&addNoteTag()}/><select aria-label="สีแท็กใหม่" value={newTagColor} onChange={e=>setNewTagColor(e.target.value)}>{noteTagColors.map(color=><option key={color.id} value={color.id}>{color.label}</option>)}</select><button className="button button-primary" onClick={addNoteTag}><Plus size={15}/> เพิ่ม</button></div></div></div><div className="modal-footer"><button className="button button-outline" onClick={()=>setSettingsOpen(false)}>ยกเลิก</button><button className="button button-primary" onClick={saveSettings}><Check size={15}/> บันทึกการตั้งค่า</button></div></section></div>}
    {showBackToTop && <button type="button" className="back-to-top no-capture" aria-label="กลับไปด้านบน" title="กลับไปด้านบน" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><ArrowUp size={19} aria-hidden="true"/></button>}
    {toast && <div className="toast" role="status"><Check size={16}/>{toast}</div>}
  </div>
}

