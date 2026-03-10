import * as pdfjsLib from 'pdfjs-dist';

// 设置 workerSrc
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

export const parseImmigrationPDF = async (file) => {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const numPages = pdf.numPages;
  
  const records = [];
  const dateRegex = /\d{4}-\d{2}-\d{2}/;

  // 逐页处理，防止不同页面的坐标重叠
  for (let i = 1; i <= numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items.map(item => ({
      text: item.str.trim(),
      x: item.transform[4],
      y: item.transform[5]
    })).filter(item => item.text !== '');
    
    // --- 每一页内部进行行分组 ---
    const pageLines = [];
    let currentLine = [];
    let lastY = -1;

    // 按 Y 坐标排序（从上到下）
    pageText.sort((a, b) => b.y - a.y);

    pageText.forEach(item => {
      if (lastY === -1 || Math.abs(item.y - lastY) < 5) {
        currentLine.push(item);
      } else {
        currentLine.sort((a, b) => a.x - b.x);
        pageLines.push(currentLine);
        currentLine = [item];
      }
      lastY = item.y;
    });
    if (currentLine.length > 0) {
      currentLine.sort((a, b) => a.x - b.x);
      pageLines.push(currentLine);
    }

    // --- 每一页内部解析数据行 ---
    pageLines.forEach((line) => {
      const rowText = line.map(item => item.text);
      const fullText = rowText.join(' ');
      
      // 过滤页眉页脚
      if (fullText.includes('查询日期') || fullText.includes('查询人姓名') || fullText.includes('公民身份号码') || 
          fullText.includes('出入境口岸') || fullText.includes('电子签名认证') || (fullText.includes('第') && fullText.includes('页'))) {
        return;
      }

      const dateMatch = rowText.find(t => dateRegex.test(t));
      const typeMatch = rowText.find(t => t === '入境' || t === '出境');
      const seqMatch = rowText.find(t => /^\d+$/.test(t));

      if (dateMatch && typeMatch) {
        const portCandidates = rowText.filter(t => 
          t.length >= 2 && 
          !dateRegex.test(t) && 
          t !== '入境' && 
          t !== '出境' && 
          !/^\d+$/.test(t) && 
          !/^[A-Z0-9]+$/.test(t)
        );
        
        const record = {
          seq: seqMatch ? parseInt(seqMatch) : null,
          date: dateMatch,
          type: typeMatch,
          port: portCandidates[portCandidates.length - 1] || ''
        };
        records.push(record);
      }
    });
  }

  // 1. 按照序号从大到小排序（NIA PDF 默认通常是按时间倒序，序号也是从大到小）
  const sortedBySeq = records.sort((a, b) => {
    if (a.seq !== null && b.seq !== null) {
      return b.seq - a.seq;
    }
    return new Date(b.date) - new Date(a.date);
  });

  // 2. 序号连续性检查
  if (sortedBySeq.length > 1) {
    for (let i = 0; i < sortedBySeq.length - 1; i++) {
      const current = sortedBySeq[i].seq;
      const next = sortedBySeq[i + 1].seq;
      if (current !== null && next !== null && current - next !== 1) {
        console.warn(`[PDF解析警告] 发现序号不连续！序号 ${current} 之后直接跳到了 ${next}，可能存在记录遗漏风险。`);
      }
    }
  }

  return sortedBySeq;
};
