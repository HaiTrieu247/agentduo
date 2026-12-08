# Các role trong chế độ team và research

Tài liệu này mô tả từng role làm gì và mỗi vòng kiểm tra được chạy tối đa bao nhiêu lần. Nội dung viết theo code ngày 2026-12-08.

Mọi con số dưới đây là giá trị mặc định. Cột "Key" cho biết key trong `config.yaml` (hoặc trong Settings của desktop) để đổi con số đó.

Cả hai chế độ dùng chung một nguyên tắc: agent chỉ trả kết quả, còn agentduo mới là bên ghi sổ, chạy, chấm và kiểm tra. Bạn chỉ nói chuyện với đúng một role: PM trong team, advisor trong research.

---

## 0. Phần chung: một lượt gọi agent

Mọi lượt gọi một member (ở cả hai chế độ) đều đi qua cùng một runner. Runner có các giới hạn sau:

| Tình huống | Số lần | Key |
|---|---|---|
| Câu trả lời sai định dạng (không phải JSON, sai schema, không qua bước kiểm tra của role) | Tối đa 2 lần thử. Lần thử sau được cho biết lỗi kèm chính câu trả lời trước. Cùng một lỗi bị từ chối 2 lần liên tiếp thì lượt gọi kết thúc. | `limits.max_retries` = 1 (tức 1 + 1 lần thử) |
| Session cũ không tiếp tục được | Chạy lại 1 lần trong session mới với toàn bộ prompt. Lần này không tính vào số lần thử ở trên. | – |
| Một job (ví dụ "dev-1 làm T3") thất bại | Sau 2 lần thất bại, job không được chạy lại trong tiến trình này cho đến khi có điều gì mới: một câu trả lời, `/resume`, hoặc autopilot thử lại sau một lúc. | – |
| Số lượt gọi chạy cùng lúc | 3 (lượt của advisor ở research không tính vào con số này) | `team.max_parallel`, `research.max_parallel` |

---

## 1. Chế độ team (`/team`, `duo team`)

### 1.1 Thành phần mặc định

| Role | Loại | Level | CLI |
|---|---|---|---|
| pm | pm | senior | Codex |
| techlead | lead | senior | Codex |
| dev | worker | senior | Claude |
| dev | worker | mid | Claude |
| qa | checker | mid | Claude |

- Có 3 level: junior, mid và senior. Level quyết định model và effort của member. Chỉ level senior có quyền review code của người khác (`can_review`).
- Bạn có thể thêm role riêng. Mỗi role thuộc một trong 4 loại: pm, lead, worker, checker.
- Một team có thể chia thành nhiều nhóm. Mỗi nhóm có đúng 1 techlead và tối đa 1 PM riêng. Chỉ PM chung (PM không thuộc nhóm nào) nói chuyện với bạn.

### 1.2 Các pha

INTAKE → PLANNING → EXECUTION → INTEGRATION → ACCEPTANCE → APPLY → DONE

### 1.3 Từng role

**PM: người duy nhất nói chuyện với bạn**
- **INTAKE.** PM hỏi lần lượt từng chủ đề: mục tiêu, phạm vi, những gì nằm ngoài phạm vi, ràng buộc, và tiêu chí nghiệm thu kiểm tra được (AC1, AC2…). Sau đó PM viết brief để bạn duyệt. Số câu hỏi không bị giới hạn: PM hỏi đến khi brief đủ rõ.
- **PLANNING.** PM đối chiếu plan của techlead với brief: mỗi tiêu chí phải có task phủ, và plan không có việc ngoài phạm vi. Nếu sai, PM gửi plan trả lại kèm từng vấn đề. Nếu đúng, PM tóm tắt plan để bạn duyệt.
- **Trong lúc team làm việc.**
  - Báo cho bạn ở các mốc. Tin xấu được báo ngay.
  - Trả lời các câu hỏi techlead đẩy lên, hoặc hỏi lại bạn.
  - Khi bạn đổi yêu cầu, viết brief mới để bạn duyệt lại.
  - Gửi ghi chú cho techlead.
- **ACCEPTANCE.** PM viết bản nghiệm thu và hỏi ý bạn. Nếu bạn muốn sửa, PM chuyển yêu cầu cho techlead.
- **Luật của team.**
  - Sau mỗi sự cố đã được giải quyết, PM viết một bài học vào `RULES.md`. File này chỉ được thêm, không bao giờ xóa hay viết lại.
  - Một lượt của PM trả lời mọi sự cố đang chờ. Khi team còn việc đang chạy, PM đợi tối đa 1 phút (khoảng báo cáo) để gom các sự cố lại.
  - PM có thể đề xuất ngoại lệ cho một luật, nhưng chỉ bạn duyệt được, bằng câu trả lời `approve`.

**Techlead**
- **Lập plan.** Techlead chia brief thành các task nhỏ, mỗi task làm và test được độc lập, và hạn chế để các task đụng chung một chỗ. Mỗi task ghi:
  - các task nó phụ thuộc;
  - người làm, chọn theo level (việc khó hoặc rủi ro giao cho senior);
  - tester và trọng tâm cần test;
  - các tiêu chí nghiệm thu nó phục vụ.
- **Triage khi một check thất bại.** Techlead chọn một trong các hành động:
  - `retry`: làm lại, kèm hướng dẫn;
  - `reassign`: giao cho người khác;
  - `fix_tests`: test sai, cần sửa test;
  - `escalate`: đẩy lên PM.
  - Riêng hành động `add_tasks` (plan thiếu task) chỉ dùng khi kiểm tra toàn bộ kết quả.
- **Trả lời câu hỏi của member đang bị kẹt.** Member không bao giờ hỏi bạn trực tiếp: câu hỏi của họ nằm trong kết quả họ trả về, và đến tay techlead.
- **Giải xung đột merge**, ở cả hai chỗ: khi merge task vào nhánh tích hợp, và khi ghi kết quả vào thư mục của bạn.
- **Review task của dev senior**, vì không có ai cùng cấp để review cho họ.
- Techlead không bao giờ tự mở rộng phạm vi. Việc gì brief không yêu cầu thì phải đưa lên PM.

**Dev (worker)**
- **Làm task.**
  - Dev làm task trong một git worktree riêng, nằm trong thư mục dữ liệu của agentduo chứ không nằm trong thư mục của bạn.
  - Dev theo quy ước của repo và chạy test trước khi báo xong.
  - Kết quả trả về là `done`, hoặc `blocked` kèm một câu hỏi rõ ràng cho techlead.
  - Mỗi task là một session riêng, nên session không mang theo lịch sử của task khác.
- **Review (chỉ dev senior).**
  - Dev senior review task của dev junior hoặc mid, trong một session review riêng. Session này không phải session đã code task đó.
  - Mỗi finding có mức độ và ghi rõ nằm trong hay ngoài phạm vi. Finding ngoài phạm vi chỉ là gợi ý.

**QA (checker)**
- **Viết test.** QA viết test song song với lúc dev code. Test dựa vào tiêu chí nghiệm thu và mô tả task, không dựa vào code. Test phải ổn định, cho cùng kết quả mỗi lần chạy. QA không bao giờ sửa code sản phẩm.
- **Check.**
  - QA chạy test trên bản ứng viên: nhánh của task cộng phần test, ghép lên nhánh tích hợp.
  - QA kết luận `pass` hoặc `fail`. Mỗi lỗi kèm cách tái hiện, và nhận định lỗi nằm ở code, ở test hay ở plan.
- **Integration check.** QA kiểm tra toàn bộ kết quả sau khi mọi task đã được merge.

**agentduo (không phải role)**
- Tạo snapshot và merge (`merge-tree`), chạy các gate.
- Merge một task chỉ khi mọi check của task đều pass. Nếu không, đưa task sang triage.
- Chỉ ghi vào thư mục của bạn ở pha APPLY, và chỉ ghi đúng cây code đã qua lần kiểm tra toàn bộ cuối cùng. Trước khi ghi, agentduo tạo backup ref, nên có thể `undo`.

### 1.4 Vòng đời một task

```
pending → coding → review → testing → merging → merged
            ↑ │       │        │          │
            │ ↓       ↓        ↓          ↓
          blocked   coding   triage   resolving
         (chờ trả   (sửa theo  (check     (xung đột
          lời)       review)    fail)       merge)
```

### 1.5 Các vòng kiểm tra và số vòng

| Vòng | Ai làm, ai kiểm | Mặc định | Khi hết vòng | Key |
|---|---|---|---|---|
| Duyệt brief | PM viết, bạn duyệt | Không giới hạn | – | – |
| Plan | Techlead viết, PM kiểm (với team có nhóm: PM của nhóm, rồi PM chung), rồi bạn duyệt | Tối đa **4 phiên bản plan** cho mỗi phiên bản brief, tính riêng cho từng nhóm | Escalate `planning` lên PM. PM trả lời thì nhóm được thêm 4 phiên bản nữa. | `limits.max_planning_rounds` (dùng chung với pipeline) |
| Review code của một task | Dev senior review dev junior/mid; techlead review dev senior | Tối đa **3 vòng review** trong một lần thử | Task sang triage để techlead quyết định | `team.limits.max_review_rounds` |
| Số lần thử một task | Mỗi lần triage chọn `retry`, `reassign` hoặc `fix_tests` được tính là một lần thử mới (lần đầu là lần thử 1) | Tối đa **3 lần thử** | Escalate `task_limit` lên PM. PM trả lời thì đếm lại từ lần thử 1. | `team.limits.max_task_attempts` |
| Chống lặp lỗi | agentduo so sánh các lỗi của lần check này với lần trước | Nếu **2 vòng sửa liên tiếp** vẫn hỏng y như cũ | Escalate `review_stalled` lên PM, không đợi đến hết số lần thử | – |
| Kiểm tra toàn bộ kết quả (INTEGRATION) | Mọi tester và các gate chạy trên nhánh tích hợp; lỗi thì techlead triage | Tối đa **3 vòng sửa** | Escalate `integration_limit` lên PM. PM trả lời thì đếm lại. | `team.limits.max_task_attempts` |
| Xung đột khi merge task | Techlead giải xung đột | **1 lần** | Escalate `merge_conflict` | – |
| Xung đột khi ghi vào thư mục của bạn | Bạn chọn: techlead giải xung đột, hoặc ghi kèm dấu xung đột để bạn tự giải | Techlead giải **1 lần** | Escalate `merge_conflict` | – |
| Nghiệm thu | PM viết, bạn duyệt | Không giới hạn (mỗi yêu cầu sửa được chuyển cho techlead) | – | – |

Mỗi lần escalate (plan không hội tụ, task hết số lần thử, lỗi lặp lại, tích hợp hết vòng) cũng được ghi thành một sự cố. Sau đó PM viết bài học từ sự cố đó vào `RULES.md`.

---

## 2. Chế độ research (`/research`, `duo research`)

### 2.1 Thành phần mặc định

| Role | Số lượng | Level | CLI |
|---|---|---|---|
| advisor | 1 | senior | Codex |
| PI | 1 | senior | Claude |
| scout | 2 | mid | Claude, Codex |
| critic | 2 | senior | Codex, Claude |
| engineer | 2 | senior | Claude, Codex |
| reviewer | 2 | senior | Codex, Claude |

- Critic luôn được chọn trên CLI khác với CLI của người viết thứ nó kiểm tra.
- Một run có 3 phase. Phase sau chỉ bắt đầu khi bạn trả lời "Next phase" ở gate:
  1. khảo sát, ra dossier;
  2. thí nghiệm;
  3. viết paper, rồi review hội nghị mô phỏng.

### 2.2 Từng role

**Advisor: người duy nhất nói chuyện với bạn**
- **Brief.** Advisor hỏi đến khi rõ câu hỏi nghiên cứu, phạm vi, thế nào là bằng chứng, và cách chọn giữa các ý tưởng. Sau đó viết brief để bạn duyệt. Brief gồm đóng góp hướng tới và các phép so sánh `Q1`, `Q2`…
- **Báo mốc.** Mỗi mốc (bàn giao, kết thúc phase, review có kết quả) là một lượt riêng của advisor. Advisor nói rõ kết quả tin được đến đâu: đã đối chiếu full text, chỉ dựa vào abstract, hay chưa kiểm.
- **Các văn bản advisor viết.**
  - Run setup: batch chạy ở đâu, mỗi run tối đa bao nhiêu phút.
  - Paper setup: template, ngôn ngữ, số trang, ẩn danh tác giả, venue để review.
  - `REPORT.md` và câu trả lời cuối.
- **Các câu hỏi advisor đặt cho bạn**: về plan hoặc contract đang tranh cãi, về việc bỏ plan. Khi bạn yêu cầu, advisor gửi trả một batch.
- Advisor không bao giờ tự duyệt batch.

**PI (principal investigator)**
- **Phase 1.**
  - Chia câu hỏi nghiên cứu thành các topic, mỗi scout nhận một topic.
  - Vẽ ra các gap, dựa trên những statement đã có trong sổ.
  - Viết plan cho các ý tưởng bạn chọn: giả thuyết, tiêu chí thành công và thất bại (cố định trước khi có kết quả), baseline, dữ liệu, metric.
  - Khi sửa plan, PI chỉ sửa đúng phần critic nêu. Phần giữ nguyên thì PI trả `null`.
- **Phase 2.**
  - Viết contract: các phép so sánh Q gắn với các run cụ thể, metric, dataset, seed, và quy tắc kết luận support hay refute.
  - Viết evaluator `eval/`. Đây là thư mục duy nhất PI được ghi.
  - Đề xuất vòng phát triển tiếp theo dựa trên kết quả trên tập dev.
  - Viết phần bằng chứng cho từng câu hỏi trong brief.
- **Phase 3.**
  - Viết paper bằng LaTeX:
    - `\cite` chỉ trỏ tới nguồn có trong sổ;
    - mọi con số chỉ được đưa vào qua `\res`;
    - con trỏ tới bằng chứng dùng `\ev`.
  - Sửa paper qua từng vòng review nội bộ.
  - Viết author response cho reviewer.
  - Viết lại paper sau review, bắt đầu từ đúng phiên bản reviewer đã đọc.

**Scout**
- **Khảo sát một topic.** Scout bắt buộc phải tìm kiếm trên web: một bài khảo sát không có lượt search nào sẽ không được tính.
  - Mỗi nguồn ghi id (arXiv, DOI hoặc URL) và đúng tên bài. agentduo tự tra lại từng nguồn.
  - Mỗi statement chỉ nói một ý, và nói rõ đó là ý trích từ nguồn hay là suy luận của scout.
- **Sửa statement bị critic bác.** Scout sửa lại hoặc rút statement đó.
- **Đề xuất ý tưởng** từ các gap còn mở. Mỗi ý tưởng có một giả thuyết bác bỏ được và nêu điểm khác so với các công trình gần nhất.
- **Phase 3.** Khi reviewer yêu cầu, scout tìm đúng tài liệu được nêu tên.

**Critic: role làm nhiều việc nhất**
- **Phase 1.**
  - Đối chiếu từng statement với nguồn (đọc full text nếu mở được, nếu không thì abstract), rồi kết luận `supported`, `partly` hoặc `unsupported`.
  - Kiểm tra cách lấp gap.
  - Kiểm tra độ mới của ý tưởng bằng cách search.
  - Xếp hạng ý tưởng: hai critic xếp theo hai thứ tự ngược nhau, rồi các cặp còn tranh cãi được đấu lại.
- **Plan.** Critic soi tính hợp lệ của plan: yếu tố gây nhiễu, thiếu baseline, metric không đo đúng điều plan muốn chứng minh. Với bản sửa, critic chỉ review phần đã đổi. Critic chỉ được nêu vấn đề mới ở phần không đổi nếu vấn đề đó nghiêm trọng (critical), và phải ghi `late_reason`.
- **Phase 2.**
  - Kiểm tra contract và evaluator.
  - Review asset.
  - Review từng vòng dev và audit lần confirm: đọc code, log và lệnh chạy, rồi kết luận `good`, `fix` hoặc `bad`, kèm đúng file và dòng.
  - Kiểm tra phần bằng chứng.
- **Phase 3.**
  - Review paper qua từng vòng: chấm điểm 1–10 kèm danh sách issue.
  - Một critic đóng vai area chair: viết ghi chú ban đầu (chỉ với NeurIPS) và meta-review. Area chair chạy trong session mới và chỉ thấy bài nộp cùng phần thảo luận.
  - Phân loại góp ý của reviewer thành việc cần làm (W) và lỗi đã xác minh (E).
  - Kiểm tra từng lỗi E trên bản viết lại.

**Engineer: mỗi thí nghiệm có một engineer**
- Engineer chỉ ghi `code/` trong thư mục của thí nghiệm:
  - asset: dataset và baseline, mỗi file kèm SHA-256;
  - code cho từng vòng dev, chỉ được đọc dữ liệu dev;
  - môi trường: lệnh check và lệnh cài.
- Sửa code sau lần confirm. Mọi thay đổi lúc này là một deviation và cần bạn cho phép.
- Làm các run mở rộng và các follow-up.
- Engineer không bao giờ sửa `eval/` và không tự ghi kết quả. agentduo chạy các run, chấm bằng evaluator đã khóa, và tự chọn phiên bản tốt nhất trên tập dev.

**Reviewer: người ngoài**
- Mỗi lần đọc là một session mới, trong thư mục riêng, với bản sao riêng của bài. Các reviewer độc lập với nhau. Reviewer không thấy sổ, brief hay điểm số nội bộ.
- Reviewer đọc bài như một bản nộp (PDF hoặc bản đọc) cùng file bổ sung, rồi chấm theo rubric của venue: NeurIPS, ICML hoặc ICLR 2026. Rubric được ghim vào run lúc review bắt đầu.
- Sau khi tác giả trả lời, reviewer đọc lại, nói ý nào đã được giải quyết và có đổi khuyến nghị hay không.

**agentduo (không phải role)**
- Tra nguồn: arXiv, Crossref, doi.org, và OpenAlex nếu bạn có key. Khi tra, agentduo chỉ gửi id hoặc tên bài.
- Ghi các sổ (S, C, R, D, X…) và dossier.
- Chỉ chạy những batch bạn đã duyệt, và chấm bằng evaluator đã khóa.
- Tự tính verdict theo quy tắc của contract, không dựa vào lời của agent.
- Kiểm tra mọi câu trả lời của agent.
- Khi bật autopilot, agentduo trả lời các điểm dừng theo luật cố định. Autopilot không bao giờ cho phép deviation và không bao giờ nâng giới hạn.

### 2.3 Hai kiểu giới hạn vòng

Với các vòng do critic kết thúc (plan, contract, phần bằng chứng, fix, paper), giới hạn có thể là một trong hai kiểu:

- **Một con số N**: vòng dừng ở phiên bản thứ N, tính cả phiên bản đầu.
- **`until_agreed`**: vòng tiếp tục đến khi critic cho qua. Nếu 2 phiên bản liên tiếp không giảm được số issue chặn (blocking) thì vòng dừng, để một critic lúc nào cũng tìm ra lỗi mới không thể giữ vòng chạy mãi.

Issue chặn là issue có mức độ `critical` hoặc `high` (key `quality_gates.blocking_severities`).

### 2.4 Phase 1: khảo sát

| Vòng | Ai làm, ai kiểm | Mặc định | Khi hết vòng hoặc khi dừng | Key |
|---|---|---|---|---|
| Duyệt brief | Advisor viết, bạn duyệt | Không giới hạn | – | – |
| Topic | PI chia | Tối đa **5 topic** | – | `research.limits.max_topics` |
| Khảo sát | Mỗi topic được 1 scout khảo sát (bắt buộc có search) | 1 lượt cho mỗi topic | Không scout nào search được thì run dừng; `/resume` thử lại | – |
| Tra nguồn | agentduo | Mỗi lần tra thử tối đa 2 lần. Trước khi viết dossier, các nguồn chưa xác minh được tra lại thêm **1 lần**. | Nguồn vẫn ở trạng thái chưa xác minh | `research.sources.resolvers` |
| Kiểm statement | Critic (khác CLI với scout) | 1 lần cho mỗi statement | – | – |
| Sửa statement bị bác | Scout sửa hoặc rút, rồi critic kiểm lại | **1 lần sửa** cho mỗi statement | Statement giữ kết luận cuối của critic | – |
| Gap | PI viết. Critic kiểm các statement gap dựa vào, và kiểm cách lấp gap. | 1 lần. Một gap bị đánh giá "unclear" được scout khảo sát lại **1 lần** và critic kiểm lại **1 lần**. | – | – |
| Ý tưởng | Các scout đề xuất (tổng tối đa 12 ý tưởng mỗi vòng, chia đều cho các scout); critic kiểm độ mới của từng ý tưởng | Tối đa **2 vòng ý tưởng**. Vòng 2 chỉ chạy khi còn dưới 3 ý tưởng xếp hạng được. | – | `research.limits.max_ideas`, `max_idea_rounds` |
| Xếp hạng | 2 critic xếp hạng theo hai thứ tự ngược nhau; sau đó các cặp còn tranh cãi được đấu lại | Tối đa **2 cặp đấu lại**. Bạn chọn từ danh sách rút gọn **5** ý tưởng. | – | `research.limits.max_duels`, `shortlist` |
| Plan | PI viết, critic review | Tối đa **3 phiên bản**. Plan được khóa khi không còn issue chặn. | Plan bị coi là tranh cãi khi hết số phiên bản, hoặc khi phiên bản mới vẫn còn đúng những issue chặn như phiên bản trước. Bạn được hỏi: thêm phiên bản, chuyển sang `until_agreed`, để nguyên, hoặc bỏ plan. | `research.limits.max_plan_rounds` |

### 2.5 Phase 2: thí nghiệm (flow develop–confirm)

| Vòng | Ai làm, ai kiểm | Mặc định | Khi hết vòng hoặc khi dừng | Key |
|---|---|---|---|---|
| Contract | PI viết contract và `eval/`, critic kiểm | Tối đa **2 phiên bản** | Contract bị coi là tranh cãi; bạn được hỏi có cho PI sửa tiếp không | `research.limits.max_contract_rounds` |
| Asset | Engineer chuẩn bị asset; batch asset chạy; critic review | Tối đa **2 lần sửa** | Thí nghiệm dừng, không có verdict; bạn được hỏi có cho sửa tiếp không | `research.limits.max_fix_rounds` |
| Môi trường của một batch | agentduo chạy lệnh check; nếu hỏng thì chạy lệnh cài, rồi check lại | Mỗi batch 1 chu trình check, cài, check lại. Nếu vẫn hỏng, batch quay về engineer (không qua critic, không tính là một lần sửa). | Khi autopilot đang bật: sau **3 batch liên tiếp** hỏng môi trường, autopilot trả quyền quyết định lại cho bạn | – |
| Một vòng dev | Engineer code; agentduo chạy trên tập dev (ứng viên hứa hẹn được chạy thêm trên các seed kiểm tra); critic review | Trong một vòng được sửa tối đa **2 lần**. Kết luận `bad` đóng vòng với kết quả rejected. Số lần sửa đếm lại từ 0 ở mỗi vòng mới. | Hết số lần sửa: thí nghiệm dừng, không có verdict, bạn được hỏi | `research.limits.max_fix_rounds` |
| Kiên nhẫn khi dev | agentduo đếm số vòng đã đóng | Sau **3 vòng liên tiếp** không lên hạng và không cải thiện đáng kể | Bạn được hỏi: chạy thêm vòng (đếm lại từ 0) hay chuyển sang confirm. Bạn cũng được hỏi khi thí nghiệm đạt mục tiêu. | `research.limits.dev_patience` |
| Confirm (chạy trên tập test) | agentduo chạy bản đã chọn | Một run bị crash, mất hoặc hết giờ được chạy lại **1 lần**, giữ nguyên code, seed và split, trong cùng batch | Run đó được ghi là thất bại | – |
| Audit lần confirm | Critic review | Tối đa **2 lần sửa**. Mỗi lần sửa là một deviation cần bạn cho phép (autopilot không bao giờ cho phép thay bạn). Deviation (D) chỉ được ghi khi batch chứa code đã sửa thực sự chạy xong. | Thí nghiệm dừng, không có verdict; bạn được hỏi | `research.limits.max_fix_rounds` |
| Phần bằng chứng | PI viết, critic kiểm | Tối đa **2 phiên bản** mỗi đợt. Một đợt mới bắt đầu sau các follow-up. | Những mục còn thiếu chuyển thành follow-up | `research.limits.max_contract_rounds` |
| Follow-up (F) | Engineer bổ sung run | Mỗi thí nghiệm chỉ có **1 follow-up** chạy tại một thời điểm. Mỗi mục chỉ được xếp hàng một lần. | Bị bỏ qua hoặc audit hỏng thì follow-up đóng lại | – |
| Run song song trên máy này | agentduo | **1** | – | `research.limits.max_parallel_runs` |
| Tổng giờ chạy trên máy này | agentduo | Không giới hạn | – | `research.limits.max_compute_hours` |

Verdict chỉ dựa vào các core run trên tập test, theo quy tắc của contract. Nếu thiếu số đo nào, verdict là inconclusive. Thí nghiệm dừng vì hết số lần sửa thì không có verdict, và không bị ghi là inconclusive.

### 2.6 Phase 3: paper và review mô phỏng

| Vòng | Ai làm, ai kiểm | Mặc định | Khi hết vòng hoặc khi dừng | Key |
|---|---|---|---|---|
| Paper | PI viết; agentduo kiểm `\cite`, `\res`, `\ev` trước khi agent nào đọc; critic (khác CLI) review | Tối đa **3 phiên bản**. Dừng sớm khi không còn issue chặn. | Giữ phiên bản có điểm tốt nhất. Phiên bản mới có điểm thấp hơn thì dừng và giữ phiên bản cũ. | `research.limits.max_paper_rounds` |
| Biên dịch LaTeX | agentduo | **3 lần** biên dịch hỏng | Dừng; giữ phiên bản tốt nhất đã có | – |
| Đọc lần đầu | 2 reviewer, mỗi người một session mới | Mỗi reviewer đọc **1 lần** | Không reviewer nào đọc xong thì review dừng | – |
| Ghi chú của area chair | Critic | **1 lần**, chỉ với NeurIPS | – | – |
| Author response | PI | **1 lần** | – | – |
| Đọc lại | Các reviewer | Mỗi reviewer **1 lần** | – | – |
| Meta-review | Critic (area chair) | **1 lần** | Nếu hỏng thì các review vẫn giữ nguyên | – |
| Phân loại góp ý | Critic phân loại thành RC (góp ý), W (việc cần làm), E (lỗi đã xác minh) | **1 lần**. Nhiều góp ý cùng đòi một việc được gộp thành một W. | Nếu hỏng thì không sửa gì, giữ phiên bản đã review | – |
| Kế hoạch sửa | Bạn chọn; autopilot chọn thay nếu bạn đã giao | 1 lần | – | – |
| Công việc ngoài phần chữ | Tìm tài liệu (scout), sửa code thí nghiệm (mở lại thí nghiệm; sau khi đã nhìn test thì là deviation chỉ bạn cho phép), thí nghiệm mới (`I1-RC5`) | Theo các giới hạn của phase 1 và 2 ở trên | – | – |
| Viết lại | PI viết từ phiên bản reviewer đã đọc; critic review từng phiên bản và kiểm từng lỗi E | Tối đa **3 phiên bản** | Phiên bản còn lỗi E mở không bao giờ được xuất. Dừng khi không còn issue chặn và lỗi E nào, khi điểm thấp hơn phiên bản đang giữ, hoặc khi hết số phiên bản. | `research.limits.max_paper_rounds` |

`/research continue` sau review sẽ đặt paper đã review sang một bên, cùng `READER.md` của nó. Paper tiếp theo được review với tên P2.

---

## 3. Tùy chỉnh

**File identity của từng role.** Mỗi file identity thay thế hẳn bản mặc định, không được nối thêm vào. Thứ tự ưu tiên: file của project, rồi file của user config, rồi bản mặc định.
- Team:
  - `.agentduo/team/roles/<role>/IDENTITY.md`
  - `.agentduo/team/levels/<level>/IDENTITY.md`
  - `.agentduo/team/agents/<tên>/AGENT.md`
- Research: `.agentduo/research/roles/<role>/IDENTITY.md`

**Thành phần và giới hạn.**
- Số người, CLI, model, level và các giới hạn ở trên được chỉnh trong `config.yaml`, hoặc trong Settings → Team / Research của desktop.
- Thay đổi model, effort và args của một member có hiệu lực từ lượt gọi tiếp theo, kể cả với run đang chạy.
- Thay đổi thành phần team hoặc các `limits.*` chỉ áp dụng cho run mới.
- Mô tả một dòng cho mỗi role: `team.roles.<role>.description`.
