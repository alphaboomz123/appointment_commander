import { describe, it, expect } from 'vitest';
import packageJsonRaw from '../../package.json?raw';

const featureModules = import.meta.glob(
  [
    '../../src/services/appointmentService.ts',
    '../../src/utils/appointmentUtils.ts',
    '../../src/utils/excelExport.ts',
    '../../src/hooks/useAppointments.ts',
    '../../src/pages/Overview.tsx',
    '../../src/components/appointments/*.tsx',
    '../../src/components/appointments/*.ts',
  ],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>;

const featureSources = Object.entries(featureModules).map(([path, source]) => ({
  path: path.replace('../../', ''),
  source,
}));

function sourceFor(suffix: string): string {
  const entry = featureSources.find((item) => item.path === suffix);
  if (!entry) throw new Error(`Missing feature file: ${suffix}`);
  return entry.source;
}

describe('read-only audit', () => {
  it('loads all feature files', () => {
    expect(featureSources.length).toBeGreaterThanOrEqual(12);
  });

  it('uses no REST write helpers or write SQL in feature files', () => {
    for (const { path, source } of featureSources) {
      expect(source, `${path} must not call restInsert/restUpdate/restDelete`).not.toMatch(/\brest(Insert|Update|Delete)\s*\(/);
      expect(source, `${path} must not call get_serialnumber/set_hosvariable`).not.toMatch(/getSerialNumber|setHosVariable/);
      expect(source, `${path} must not contain SQL DML keywords`).not.toMatch(/\b(INSERT\s+INTO|UPDATE\s+oapp|DELETE\s+FROM|DROP\s+TABLE|ALTER\s+TABLE)\b/i);
    }
  });

  it('uses no direct fetch or write HTTP methods in feature files', () => {
    for (const { path, source } of featureSources) {
      expect(source, `${path} must not call fetch directly`).not.toMatch(/\bfetch\s*\(/);
      expect(source, `${path} must not use write HTTP methods`).not.toMatch(/method:\s*['"](POST|PUT|DELETE|PATCH)['"]/);
    }
    const service = sourceFor('src/services/appointmentService.ts');
    expect(service).toContain('executeSqlViaApi');
  });

  it('does not add authentication endpoints or stored credentials', () => {
    const all = featureSources.map((item) => item.source).join('\n');
    expect(all).not.toMatch(/\/api\/rest/);
    expect(all).not.toMatch(/localStorage|document\.cookie/);
    expect(all).not.toMatch(/opduser|opdconfig/);
  });

  it('feature components contain no save/edit/delete forms', () => {
    for (const { path, source } of featureSources) {
      expect(source, `${path} must not contain <form`).not.toMatch(/<form\b/i);
    }
  });

  it('feature files never search sensitive patient or doctor name columns', () => {
    const service = sourceFor('src/services/appointmentService.ts');
    expect(service).not.toMatch(/LIKE[^\n]*(fname|lname|d\.name)/i);
    expect(service).not.toMatch(/(fname|lname|d\.name)[^\n]*LIKE/i);
  });

  it('no new dependencies were added to package.json', () => {
    const pkg = JSON.parse(packageJsonRaw) as {
      dependencies: Record<string, string>;
    };
    expect(Object.keys(pkg.dependencies).sort()).toEqual([
      '@radix-ui/react-slot',
      '@tailwindcss/vite',
      'class-variance-authority',
      'clsx',
      'date-fns',
      'lucide-react',
      'radix-ui',
      'react',
      'react-dom',
      'react-is',
      'react-router-dom',
      'recharts',
      'tailwind-merge',
      'tailwindcss',
    ]);
  });

  it('component directory contains expected components', () => {
    const componentPaths = featureSources
      .map((item) => item.path)
      .filter((path) => path.startsWith('src/components/appointments/'));
    expect(componentPaths).toEqual(expect.arrayContaining([
      'src/components/appointments/AppointmentFilters.tsx',
      'src/components/appointments/AppointmentTable.tsx',
      'src/components/appointments/DailyAppointmentsChart.tsx',
      'src/components/appointments/TimeSlotChart.tsx',
      'src/components/appointments/StatusBreakdown.tsx',
      'src/components/appointments/ExportExcelButton.tsx',
      'src/components/appointments/AppointmentKpiCards.tsx',
    ]));
  });
});
