// Example — exercise the same reader as a Studio export, with fictional bilingual data.
import { readWorksheet } from './worksheet';

/** A shared ID and URL refer to different excerpts in two specialist catalogs. */
export function sampleWorksheet(zh: boolean) {
  const url = 'https://example.org/tool-library';
  const title = zh ? '社区工具借用试点记录' : 'Tool library pilot log';
  return readWorksheet({
    source: 'launchlens-research-studio', schemaVersion: '1.2.0',
    session: { query: zh ? '社区工具站值得延长取件时间吗？' : 'Should our tool library offer evening pickups?' },
    validation: { provenance: { mockAgents: ['market-sizer'] } },
    outputs: {
      'market-sizer': {
        agent: 'market-sizer',
        marketSize: { tam: 2400, sam: 600, som: 90, unit: 'users', sources: ['pilot'] },
        citations: [{ id: 'pilot', title, url, snippet: zh
          ? '试点覆盖 2,400 名居民。600 人符合条件，首月有 90 人借用工具。'
          : 'Of 2,400 residents, 600 were eligible and 90 borrowed tools in the first month.' }],
      },
      'competitor-analyst': {
        agent: 'competitor-analyst',
        competitors: [
          { name: zh ? '榆树街工具站' : 'Elm Street Tools', citations: ['hours'],
            differentiation: zh ? '周四提供晚间自取。' : 'Offers Thursday evening pickups.' },
          { name: zh ? '河畔维修社' : 'Riverside Repair', citations: ['roster'],
            differentiation: zh ? '周末开放。' : 'Opens on weekends.' },
        ],
        citations: [
          { id: 'hours', title: zh ? '志愿者值班表' : 'Volunteer rota', snippet: zh
            ? '周四的最后一班延长到晚上八点。' : 'The final Thursday shift now ends at 8 pm.' },
          { id: 'roster', title: zh ? '夏季值班表' : 'Summer rota', snippet: '' },
        ],
      },
      'pain-detective': {
        agent: 'pain-detective',
        painPoints: [
          { pain: zh ? '下班后赶不上关门时间' : 'Commuters miss closing time', citations: ['pilot', 'interviews'] },
          { pain: zh ? '周末排队时间过长' : 'Long weekend queues', citations: [] },
        ],
        citations: [{ id: 'pilot', title, url, snippet: zh
          ? '12 位受访者中，7 位在下午五点半后才能到店。'
          : 'Seven of twelve interviewees could only arrive after 5:30 pm.' }],
      },
    },
  });
}
