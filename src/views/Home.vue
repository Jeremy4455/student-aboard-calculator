<template>
  <div class="home-container">
    <el-header class="header">
      <h1>香港留学生出境时长计算器</h1>
      <p>自动解析出入境记录 PDF，快速核算落户资格</p>
    </el-header>

    <el-main class="main-content">
      <el-row :gutter="20">
        <!-- 左侧输入区 -->
        <el-col :xs="24" :sm="24" :md="8">
          <el-card class="input-card" header="上传与配置">
            <el-form label-position="top">
              <el-form-item label="1. 上传出入境记录 PDF">
                <el-upload
                  class="upload-demo"
                  drag
                  action="#"
                  :auto-upload="false"
                  :on-change="handleFileChange"
                  :limit="1"
                  accept=".pdf"
                >
                  <el-icon class="el-icon--upload"><upload-filled /></el-icon>
                  <div class="el-upload__text">
                    将文件拖到此处，或 <em>点击上传</em>
                  </div>
                  <template #tip>
                    <div class="el-upload__tip">
                      请上传国家移民管理局提供的出入境记录 PDF 文件
                    </div>
                  </template>
                </el-upload>
              </el-form-item>

              <el-form-item label="2. 留学时间范围">
                <div class="date-picker-group">
                  <el-date-picker
                    v-model="startDate"
                    type="date"
                    placeholder="开学时间"
                    style="width: 100%; margin-bottom: 10px;"
                    format="YYYY-MM-DD"
                    value-format="YYYY-MM-DD"
                  />
                  <el-date-picker
                    v-model="endDate"
                    type="date"
                    placeholder="毕业时间"
                    style="width: 100%;"
                    format="YYYY-MM-DD"
                    value-format="YYYY-MM-DD"
                  />
                </div>
              </el-form-item>

              <el-button 
                type="primary" 
                class="calculate-btn" 
                :loading="loading" 
                @click="startCalculation"
                :disabled="!pdfFile || !startDate || !endDate"
              >
                开始计算
              </el-button>
            </el-form>
          </el-card>

          <!-- 结果摘要 -->
          <el-card v-if="result" class="summary-card" :class="{ 'pass': isEligible, 'fail': !isEligible }">
            <template #header>
              <div class="card-header">
                <span>核算结果</span>
              </div>
            </template>
            <div class="result-value">
              <div class="label">累计出境天数</div>
              <div class="value">{{ result.totalDays }} <span class="unit">天</span></div>
            </div>
            <div class="status-alert">
              <el-alert
                v-if="isEligible"
                title="符合上海落户要求"
                type="success"
                description="您的累计出境天数已超过 180 天。"
                :closable="false"
                show-icon
              />
              <el-alert
                v-else
                :title="`不符合要求，相差 ${180 - result.totalDays} 天`"
                type="error"
                description="上海留学生落户要求留学期间境外累计停留时间必须大于等于 180 天。"
                :closable="false"
                show-icon
              />
            </div>
          </el-card>
        </el-col>

        <!-- 右侧展示区 -->
        <el-col :xs="24" :sm="24" :md="16">
          <el-empty v-if="!result" description="请上传 PDF 并设置时间范围后开始计算" />
          
          <template v-else>
            <!-- 图表展示 -->
            <el-card class="chart-card" header="出境天数分布">
              <div class="chart-container">
                <Bar :data="chartData" :options="chartOptions" />
              </div>
            </el-card>

            <!-- 详细表格 -->
            <el-card class="table-card">
              <template #header>
                <div class="table-header">
                  <span>详细出入境记录</span>
                  <el-button size="small" type="success" @click="exportCSV">导出 CSV</el-button>
                </div>
              </template>
              <el-table :data="result.intervals" border stripe style="width: 100%">
                <el-table-column prop="exit" label="出境日期" />
                <el-table-column prop="entry" label="入境日期" />
                <el-table-column prop="days" label="停留天数" sortable />
                <el-table-column label="备注">
                  <template #default="scope">
                    <el-tag v-if="scope.row.isFromStart" type="warning" size="small">计算自开学日期</el-tag>
                    <el-tag v-if="scope.row.isUntilEnd" type="warning" size="small">计算至截止日期</el-tag>
                  </template>
                </el-table-column>
              </el-table>
            </el-card>
          </template>
        </el-col>
      </el-row>
    </el-main>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { UploadFilled } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { parseImmigrationPDF } from '@/utils/pdfParser';
import { calculateStayDuration } from '@/utils/calculator';
import { Bar } from 'vue-chartjs';
import {
  Chart as ChartJS,
  Title,
  Tooltip,
  Legend,
  BarElement,
  CategoryScale,
  LinearScale
} from 'chart.js';
import dayjs from 'dayjs';

ChartJS.register(Title, Tooltip, Legend, BarElement, CategoryScale, LinearScale);

const pdfFile = ref(null);
const startDate = ref('');
const endDate = ref('');
const loading = ref(false);
const result = ref(null);
const rawRecords = ref([]);

const isEligible = computed(() => result.value?.totalDays >= 180);

const handleFileChange = (file) => {
  pdfFile.value = file.raw;
};

const startCalculation = async () => {
  if (!pdfFile.value || !startDate.value || !endDate.value) return;
  
  loading.value = true;
  
  try {
    rawRecords.value = await parseImmigrationPDF(pdfFile.value);
    result.value = calculateStayDuration(rawRecords.value, startDate.value, endDate.value);
    ElMessage.success('计算完成');
  } catch (error) {
    ElMessage.error('PDF 解析失败，请确保上传的是正确的出入境记录文件');
  } finally {
    loading.value = false;
  }
};

// 图表数据处理
const chartData = computed(() => {
  if (!result.value) return { labels: [], datasets: [] };

  const monthMap = {};
  result.value.intervals.forEach(interval => {
    let current = dayjs(interval.exit).startOf('day');
    const end = dayjs(interval.entry).startOf('day');

    while (current.isBefore(end) || current.isSame(end, 'day')) {
      const monthStr = current.format('YYYY-MM');
      const monthEnd = current.endOf('month').startOf('day');
      
      // 取本月结束和区间结束的较早者
      const chunkEnd = monthEnd.isBefore(end) ? monthEnd : end;
      const daysInMonth = chunkEnd.diff(current, 'day') + 1;
      
      monthMap[monthStr] = (monthMap[monthStr] || 0) + daysInMonth;
      
      // 移动到下个月的第一天
      current = monthEnd.add(1, 'day');
    }
  });

  const sortedMonths = Object.keys(monthMap).sort();

  return {
    labels: sortedMonths,
    datasets: [
      {
        label: '出境天数',
        backgroundColor: '#409eff',
        data: sortedMonths.map(m => monthMap[m])
      }
    ]
  };
});

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    title: { display: true, text: '每月累计出境天数' }
  }
};

const exportCSV = () => {
  if (!result.value) return;
  
  const headers = ['出境日期', '入境日期', '停留天数', '备注'];
  const rows = result.value.intervals.map(row => {
    let remark = '';
    if (row.isFromStart) remark = '计算自开学日期';
    if (row.isUntilEnd) remark = '计算至截止日期';
    return [
      row.exit,
      row.entry,
      row.days,
      remark
    ];
  });

  const csvContent = [
    headers.join(','),
    ...rows.map(r => r.join(','))
  ].join('\n');

  const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', `出入境核算结果_${dayjs().format('YYYYMMDD')}.csv`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};
</script>

<style scoped>
.home-container {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
}

.header {
  text-align: center;
  margin-bottom: 40px;
  height: auto !important;
}

.header h1 {
  font-size: 2.5rem;
  color: #303133;
  margin-bottom: 10px;
}

.header p {
  color: #909399;
  font-size: 1.1rem;
}

.main-content {
  padding: 0;
}

.input-card, .summary-card, .chart-card, .table-card {
  margin-bottom: 20px;
  border-radius: 12px;
  box-shadow: 0 4px 12px rgba(0,0,0,0.05) !important;
}

.calculate-btn {
  width: 100%;
  margin-top: 20px;
  height: 44px;
  font-size: 1.1rem;
}

.result-value {
  text-align: center;
  padding: 20px 0;
}

.result-value .label {
  font-size: 1.1rem;
  color: #606266;
  margin-bottom: 10px;
}

.result-value .value {
  font-size: 3rem;
  font-weight: bold;
  color: #303133;
}

.result-value .unit {
  font-size: 1.2rem;
  font-weight: normal;
}

.summary-card.pass {
  border-top: 6px solid #67c23a;
}

.summary-card.fail {
  border-top: 6px solid #f56c6c;
}

.status-alert {
  margin-top: 10px;
}

.chart-container {
  height: 300px;
}

.table-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.date-picker-group {
  display: flex;
  flex-direction: column;
}

@media (max-width: 768px) {
  .header h1 {
    font-size: 1.8rem;
  }
}
</style>
