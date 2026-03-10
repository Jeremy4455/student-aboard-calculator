import dayjs from 'dayjs';
import isBetween from 'dayjs/plugin/isBetween';

dayjs.extend(isBetween);

export const calculateStayDuration = (records, startDate, endDate) => {
  if (!startDate || !endDate || records.length === 0) return { totalDays: 0, intervals: [] };

  const start = dayjs(startDate);
  const graduationDate = dayjs(endDate);
  const today = dayjs();
  const actualEnd = graduationDate.isBefore(today, 'day') ? graduationDate : today;

  // 1. 过滤并在范围内排序（升序）
  let sortedRecords = records
    .map(r => ({ ...r, dateObj: dayjs(r.date) }))
    .filter(r => r.dateObj.isBetween(start, actualEnd, 'day', '[]'))
    .sort((a, b) => a.dateObj.unix() - b.dateObj.unix());

  if (sortedRecords.length === 0) return { totalDays: 0, intervals: [] };

  const rawIntervals = [];

  // 2. 特殊情况：开头是入境
  if (sortedRecords[0].type === '入境') {
    rawIntervals.push({
      exit: start,
      entry: sortedRecords[0].dateObj,
      isFromStart: true,
      port: sortedRecords[0].port
    });
  }

  // 3. 提取所有原始出境区间
  for (let i = 0; i < sortedRecords.length; i++) {
    const record = sortedRecords[i];
    if (record.type === '出境') {
      let nextEntry = null;
      for (let j = i + 1; j < sortedRecords.length; j++) {
        if (sortedRecords[j].type === '入境') {
          nextEntry = sortedRecords[j];
          break;
        }
      }
      rawIntervals.push({
        exit: record.dateObj,
        entry: nextEntry ? nextEntry.dateObj : actualEnd,
        isUntilEnd: !nextEntry,
        port: nextEntry ? nextEntry.port : '（未回国，计至截止日期）'
      });
      // 如果找到了入境，下一次从该入境之后开始，避免重复配对
      if (nextEntry) {
        const nextIndex = sortedRecords.indexOf(nextEntry);
        if (nextIndex > i) i = nextIndex;
      }
    }
  }

  if (rawIntervals.length === 0) return { totalDays: 0, intervals: [] };

  // 4. 合并重叠或相连的区间
  // 按照出境日期排序（其实已经是有序的了，但保险起见再排一次）
  rawIntervals.sort((a, b) => a.exit.unix() - b.exit.unix());

  const mergedIntervals = [];
  let current = { ...rawIntervals[0] };

  for (let i = 1; i < rawIntervals.length; i++) {
    const next = rawIntervals[i];

    // 如果当前区间的入境日期 >= 下一个区间的出境日期，说明重叠
    if (current.entry.isSame(next.exit, 'day') || current.entry.isAfter(next.exit, 'day')) {
      // 合并：保留较早的 exit 和 较晚的 entry
      if (next.entry.isAfter(current.entry, 'day')) {
        current.entry = next.entry;
        current.isUntilEnd = next.isUntilEnd;
        current.port = next.port;
      }
      // 标记是否来自开学（只要合并中有一个来自开学就是）
      current.isFromStart = current.isFromStart || next.isFromStart;
    } else {
      mergedIntervals.push(current);
      current = { ...next };
    }
  }
  mergedIntervals.push(current);

  // 5. 最终计算天数
  let totalDays = 0;
  const resultIntervals = mergedIntervals.map(inv => {
    const days = inv.entry.diff(inv.exit, 'day') + 1;
    totalDays += days;
    return {
      exit: inv.exit.format('YYYY-MM-DD'),
      entry: inv.entry.format('YYYY-MM-DD'),
      days: days,
      isFromStart: inv.isFromStart,
      isUntilEnd: inv.isUntilEnd,
      port: inv.port
    };
  });

  return { totalDays, intervals: resultIntervals };
};
