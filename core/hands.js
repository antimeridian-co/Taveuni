// 방이 직원에게 쥐여 주는 도구. 어느 AI가 앉아도 같은 도구를 쓰므로, AI가 바뀌거나 업데이트되어도 방의 일은 그대로다.
// reads: 읽기만 한다. saves: 사용자의 승인을 받아야 저장된다. asks: 사용자에게 묻는다.
// web: 인터넷. 자리에 앉은 AI가 가진 검색을 쓰므로, 무엇으로 찾는지는 engines의 파일이 정한다.
import { tr } from '../public/lang.js';
import { z } from 'zod';

const file = z.string().min(1).describe(tr`작업 폴더에서부터의 파일 경로. 맨 위에 있는 파일이면 이름만 쓴다.`);
const about = z.string().min(1).describe(tr`승인할지 정할 사용자에게 이 수정으로 무엇이 달라지는지 말하는 한 문장. 존댓말로 쓰고 코드 이름은 쓰지 않는다.`);

export const HANDS = {
  search: { reads: true, web: true, about: tr`인터넷에서 찾는다.`, input: { query: z.string().min(2) } },
  visit: { reads: true, web: true, about: tr`웹페이지 하나를 연다.`, input: { url: z.string() } },
  read: { reads: true, about: tr`파일을 읽는다. 사진 파일이면 사진을 본다.`, input: { file } },
  find: { reads: true, about: tr`작업 폴더의 파일을 찾는다. 아무것도 넣지 않으면 모두 꼽고, text를 넣으면 그 글이 나오는 줄을 찾는다.`, input: { text: z.string().optional().describe(tr`찾을 글`), name: z.string().optional().describe(tr`파일 경로에 들어 있는 글자. 폴더나 종류를 좁힐 때 넣는다.`) } },
  fix: {
    saves: true, about: tr`있는 파일에서 바꿀 곳을 모두 모아 한 번에 고친다. 사용자에게 한 번만 저장할지 묻는다.`,
    input: {
      file, about,
      edits: z.array(z.object({ old: z.string().min(1).describe(tr`지금 파일에 있는 글. 파일에 한 번만 나오게 넉넉히 적는다.`), new: z.string().describe(tr`바꿀 글`), all: z.boolean().optional().describe(tr`나오는 곳을 모두 바꿀 때만 true`) })).min(1).describe(tr`바꿀 곳. 떨어져 있어도 한 번에 모두 넣는다.`),
    },
  },
  make: { saves: true, about: tr`새 파일을 만든다. 있는 파일은 처음부터 다시 쓸 때만 이것으로 쓴다. 사용자에게 저장할지 묻는다.`, input: { file, about, content: z.string().describe(tr`파일에 담을 글 전체`) } },
  plan: { asks: true, about: tr`고치기 전에 계획을 사용자에게 보이고 확인받는다.`, input: { text: z.string().min(1).describe(tr`무엇이 어떻게 달라지는지 사용자가 읽을 글. 코드는 넣지 않는다.`) } },
  ask: {
    asks: true, about: tr`사용자가 골라야 다음으로 갈 수 있을 때 선택지를 보이고 묻는다. 사용자는 선택지에 없는 답도 쓸 수 있다.`,
    input: { questions: z.array(z.object({ question: z.string().min(1), options: z.array(z.object({ label: z.string().min(1).describe(tr`짧은 이름`), description: z.string().optional().describe(tr`고르면 무엇이 달라지는지`) })).min(2).max(4), several: z.boolean().optional().describe(tr`여럿을 고를 수 있을 때만 true`) })).min(1).max(3) },
  },
};
