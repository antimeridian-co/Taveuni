// 쓸 수 있는 AI. 방은 아래 다섯 가지만 알고, 어느 회사의 AI인지는 모른다.
// look: 이 PC에 있는 프로그램과 모델을 다시 살핀다. state: 지금 쓸 수 있는 모델. open: 직원 자리에 앉힌다.
// gate: 연결된 방식(off, key, own). connect, disconnect: 키로 연결하고 끊는다. keys: 키를 만드는 곳.
// write: 짧은 글 한 편을 쓰게 한다. why: 오류를 사람이 읽을 말로 옮긴다. title과 maker는 화면에 보일 이름과 만든 회사다.
import * as claude from './claude.js';

export const engines = { claude };
