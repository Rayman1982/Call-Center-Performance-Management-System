import React, { useState, useMemo } from 'react';
import { 
  Search, 
  Upload, 
  Download, 
  ChevronLeft, 
  ChevronRight, 
  Filter,
  Save,
  AlertCircle,
  Clock,
  User,
  Calendar as CalendarIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { db, auth, logAudit, handleFirestoreError, OperationType } from '../firebase';
import { collection, doc, setDoc, Timestamp, query, where, onSnapshot } from 'firebase/firestore';
import { BreakSchedule, Employee } from '../types';

interface BreakScheduleViewProps {
  employees: Employee[];
  theme: 'light' | 'dark';
  lang: 'ar' | 'en';
}

export default function BreakScheduleView({ employees, theme, lang }: BreakScheduleViewProps) {
  const [schedules, setSchedules] = useState<BreakSchedule[]>([]);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [editingSlot, setEditingSlot] = useState<{ agentId: string, time: string } | null>(null);

  // Generate 15-min time slots for 24 hours
  const timeSlots = useMemo(() => {
    const slots = [];
    for (let h = 0; h < 24; h++) {
      for (let m = 0; m < 60; m += 15) {
        slots.push(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`);
      }
    }
    return slots;
  }, []);

  // Listen to schedules for selected date
  React.useEffect(() => {
    const q = query(collection(db, 'schedules'), where('date', '==', selectedDate));
    const unsub = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as BreakSchedule));
      setSchedules(data);
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'schedules'));
    return () => unsub();
  }, [selectedDate]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const text = event.target?.result as string;
        const lines = text.split('\n').filter(l => l.trim());
        if (lines.length < 3) throw new Error('Invalid file format');

        // Simple parser for the provided semicolon format
        const dataRows = lines.slice(2);
        const newSchedules: BreakSchedule[] = [];

        for (const row of dataRows) {
          const parts = row.split(';');
          if (parts.length < 4) continue;

          const dateStr = parts[0].trim();
          const agentName = parts[1].trim();
          const shift = parts[2].trim();
          const status = parts[3].trim();

          if (!agentName) continue;

          // Find employee ID
          const employee = employees.find(e => e.name === agentName);
          const agentId = employee?.id || agentName.replace(/\s+/g, '_').toLowerCase();

          const slots: { [key: string]: string } = {};
          // Map parts to time slots (starting from index 4)
          // The CSV has a complex mapping, we'll assume sequential 15-min slots for simplicity in this demo
          // In a real app, we'd map based on the header row
          timeSlots.forEach((time, idx) => {
            const val = parts[idx + 4]?.trim();
            if (val) slots[time] = val;
          });

          const schedule: BreakSchedule = {
            id: `${selectedDate}_${agentId}`,
            agentId,
            agentName,
            date: selectedDate,
            shift,
            status: status === 'OFF' ? 'OFF' : (status === 'AL' ? 'AL' : 'Available'),
            slots,
            updatedAt: Timestamp.now(),
            updatedBy: auth.currentUser?.uid || 'system'
          };

          await setDoc(doc(db, 'schedules', schedule.id), schedule);
          newSchedules.push(schedule);
        }

        await logAudit('INSERT', 'Schedules', 'BULK_UPLOAD', null, { count: newSchedules.length, date: selectedDate });
        alert(lang === 'ar' ? `تم رفع ${newSchedules.length} جدول بنجاح` : `Uploaded ${newSchedules.length} schedules successfully`);
      } catch (err) {
        console.error(err);
        alert(lang === 'ar' ? 'فشل في معالجة الملف' : 'Failed to process file');
      } finally {
        setIsUploading(false);
      }
    };
    reader.readAsText(file);
  };

  const updateSlot = async (agentId: string, time: string, value: string) => {
    const schedule = schedules.find(s => s.agentId === agentId);
    if (!schedule) return;

    const oldSlots = { ...schedule.slots };
    const newSlots = { ...schedule.slots, [time]: value };

    try {
      await setDoc(doc(db, 'schedules', schedule.id), {
        ...schedule,
        slots: newSlots,
        updatedAt: Timestamp.now(),
        updatedBy: auth.currentUser?.uid
      });
      await logAudit('UPDATE', 'Schedules', schedule.id, { slots: oldSlots }, { slots: newSlots });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'schedules');
    }
  };

  const filteredSchedules = schedules.filter(s => 
    s.agentName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Conflict detection: Count agents on break per slot
  const conflictStats = useMemo(() => {
    const stats: { [time: string]: number } = {};
    schedules.forEach(s => {
      Object.entries(s.slots).forEach(([time, val]) => {
        // Assume numeric codes > 0 or specific strings mean "Break"
        if (val && val !== '0' && val !== 'OFF' && val !== 'AL') {
          stats[time] = (stats[time] || 0) + 1;
        }
      });
    });
    return stats;
  }, [schedules]);

  const totalAgents = employees.length || 1;
  const threshold = 0.3; // 30% limit

  return (
    <div className="space-y-6">
      {/* Header Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="relative">
            <CalendarIcon className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input 
              type="date" 
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className={`pl-10 pr-4 py-2 rounded-xl border outline-none focus:ring-2 focus:ring-gold transition-all ${
                theme === 'dark' ? 'bg-white/5 border-white/10 text-white' : 'bg-white border-gray-200'
              }`}
            />
          </div>
          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input 
              type="text" 
              placeholder={lang === 'ar' ? 'بحث عن موظف...' : 'Search agent...'}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={`w-full pl-10 pr-4 py-2 rounded-xl border outline-none focus:ring-2 focus:ring-gold transition-all ${
                theme === 'dark' ? 'bg-white/5 border-white/10 text-white' : 'bg-white border-gray-200'
              }`}
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <label className="golden-button flex items-center gap-2 cursor-pointer">
            <Upload size={18} />
            {lang === 'ar' ? 'رفع ملف (CSV)' : 'Upload CSV'}
            <input type="file" accept=".csv" onChange={handleFileUpload} className="hidden" disabled={isUploading} />
          </label>
          <button className={`p-2 rounded-xl border transition-colors ${theme === 'dark' ? 'border-white/10 hover:bg-white/5' : 'border-gray-200 hover:bg-gray-50'}`}>
            <Download size={18} />
          </button>
        </div>
      </div>

      {/* Conflict Summary */}
      <div className={`p-4 rounded-2xl border flex items-center gap-4 ${theme === 'dark' ? 'bg-white/5 border-white/10' : 'bg-amber-50 border-amber-100'}`}>
        <AlertCircle className="text-amber-500" size={24} />
        <div>
          <h4 className="font-bold text-sm">{lang === 'ar' ? 'تنبيهات التعارض' : 'Conflict Alerts'}</h4>
          <p className="text-xs text-gray-500">
            {lang === 'ar' 
              ? `يتم التنبيه إذا تجاوز عدد الموظفين في الاستراحة ${Math.round(threshold * 100)}% من الفريق.` 
              : `Alerts trigger if more than ${Math.round(threshold * 100)}% of the team is on break.`}
          </p>
        </div>
      </div>

      {/* Grid View */}
      <div className={`rounded-2xl border overflow-hidden ${theme === 'dark' ? 'bg-[#1E1E1E] border-white/5' : 'bg-white border-gray-100'}`}>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className={`border-b ${theme === 'dark' ? 'border-white/5 bg-white/2' : 'border-gray-100 bg-gray-50'}`}>
                <th className="sticky left-0 z-10 p-4 text-left font-bold text-xs uppercase tracking-wider min-w-[200px] bg-inherit">
                  {lang === 'ar' ? 'الموظف / الوردية' : 'Agent / Shift'}
                </th>
                {timeSlots.map(time => {
                  const count = conflictStats[time] || 0;
                  const isConflict = count / totalAgents > threshold;
                  return (
                    <th key={time} className={`p-2 text-center min-w-[60px] border-l ${theme === 'dark' ? 'border-white/5' : 'border-gray-100'}`}>
                      <div className="text-[10px] font-mono text-gray-400">{time}</div>
                      {count > 0 && (
                        <div className={`text-[9px] font-bold mt-1 px-1 rounded ${isConflict ? 'bg-red-500 text-white' : 'bg-gold text-black'}`}>
                          {count}
                        </div>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-white/5">
              {filteredSchedules.map((schedule) => (
                <tr key={schedule.id} className="hover:bg-gray-50 dark:hover:bg-white/2 transition-colors">
                  <td className="sticky left-0 z-10 p-4 bg-inherit border-r dark:border-white/5">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-gold/20 flex items-center justify-center text-gold-dark font-bold text-xs">
                        {schedule.agentName[0]}
                      </div>
                      <div>
                        <div className="text-sm font-bold">{schedule.agentName}</div>
                        <div className="text-[10px] text-gray-500 uppercase">{schedule.shift}</div>
                      </div>
                    </div>
                  </td>
                  {timeSlots.map(time => {
                    const value = schedule.slots[time];
                    const isBreak = value && value !== '0' && value !== 'OFF' && value !== 'AL';
                    const isOff = value === 'OFF' || schedule.status === 'OFF';
                    const isAL = value === 'AL' || schedule.status === 'AL';

                    return (
                      <td 
                        key={time} 
                        className={`p-0 border-l cursor-pointer transition-all ${theme === 'dark' ? 'border-white/5' : 'border-gray-100'}`}
                        onClick={() => {
                          const newVal = isBreak ? '0' : '1'; // Toggle logic
                          updateSlot(schedule.agentId, time, newVal);
                        }}
                      >
                        <div className={`h-10 w-full flex items-center justify-center text-[10px] font-bold transition-all ${
                          isBreak ? 'bg-gold text-black' : 
                          isOff ? 'bg-gray-200 dark:bg-white/5 text-gray-400' :
                          isAL ? 'bg-blue-100 dark:bg-blue-900/20 text-blue-500' :
                          'hover:bg-gold/10'
                        }`}>
                          {isBreak ? (lang === 'ar' ? 'استراحة' : 'Break') : ''}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-6 text-xs text-gray-500">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded bg-gold" />
          <span>{lang === 'ar' ? 'فترة استراحة' : 'Break Period'}</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded bg-gray-200 dark:bg-white/10" />
          <span>{lang === 'ar' ? 'خارج الوردية / OFF' : 'Off Shift'}</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded bg-blue-100 dark:bg-blue-900/20" />
          <span>{lang === 'ar' ? 'إجازة / AL' : 'Annual Leave'}</span>
        </div>
      </div>
    </div>
  );
}
