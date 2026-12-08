Tôi đã đọc toàn bộ file `team-research-roles.md` của AgentDuo. Theo tôi, vấn đề lớn nhất của pipeline hiện tại không nằm ở khả năng của Codex hay Claude, mà nằm ở **cách AgentDuo tổ chức, điều phối và kiểm soát hai AI này**.

Bạn đang mô phỏng một tổ chức gồm nhiều nhân sự, nhiều cấp quản lý, nhiều bước bàn giao và phê duyệt. Cách này có ưu điểm về kiểm soát chất lượng, nhưng lại mang cả những chi phí quản lý của con người vào hệ thống AI.

Tôi đề xuất chuyển AgentDuo từ kiến trúc **Role-based Pipeline** (điều phối theo chức danh) sang **Adaptive Dual-Agent Pipeline** (hai agent phối hợp linh hoạt theo tính chất và độ khó của công việc).

# **1. Những vấn đề của pipeline hiện tại**

| Vấn đề                   | Team                     | Research                      |
| ------------------------ | ------------------------ | ----------------------------- |
| Số lượng member mặc định | 5                        | 10                            |
| Chi phí điều phối        | PM, Techlead             | Advisor, PI                   |
| Kiểm tra nhiều tầng      | Review, QA, Integration  | Critic, Audit, Reviewer       |
| Vòng lặp sửa chữa        | Nhiều giới hạn lồng nhau | Nhiều vòng theo từng artifact |
| Phê duyệt của người dùng | Nhiều giai đoạn          | Nhiều gate và batch           |
| Chi phí context          | Session riêng theo task  | Nhiều role và session độc lập |

Các đặc điểm này được thể hiện trong cấu hình và vòng đời của hai chế độ trong tài liệu.&#x20;

team-research-roles.md

team-research-roles.md

team-research-roles.md



Có năm điểm tôi cho rằng cần thay đổi nhất:

- **Over-orchestration:** AI phải dành quá nhiều công sức để lập kế hoạch, phân công, báo cáo và chuyển giao thay vì trực tiếp thực hiện công việc.
- **Over-review:** Một kết quả có thể bị kiểm tra nhiều lần, kể cả khi đã đáp ứng yêu cầu.
- **Context fragmentation:** Các agent phải đọc lại thông tin, tái xây dựng hiểu biết về dự án khi chuyển role hoặc session.
- **Retry amplification:** Vòng sửa code, vòng review, vòng triage và vòng retry có thể nhân chi phí lên nhiều lần.
- **Fixed workflow:** Công việc đơn giản và công việc phức tạp đều phải đi qua nhiều bước tương tự nhau.

Tuy nhiên, kiến trúc hiện tại có những điểm rất đáng giữ lại: Git worktree, backup và undo, evaluator được khóa, phân tách dữ liệu dev/test, xác minh nguồn và nguyên tắc AgentDuo chịu trách nhiệm thực thi thay vì tin hoàn toàn vào lời báo cáo của AI.

**Tôi sẽ giảm các tầng quản lý, không loại bỏ những cơ chế đảm bảo tính đúng đắn.**

# **2. Kiến trúc mới: AgentDuo Adaptive Engine**

Thay vì duy trì 5–10 member với các chức danh cố định, tôi đề xuất chỉ duy trì **hai agent logic chính và một bộ điều phối bằng code**.

**User**

Yêu cầu · Mục tiêu · Ràng buộc

## **AgentDuo Orchestrator**

Router · Scheduler · Budget · State machineĐiều phối bằng code, không cần thêm LLM

## **Codex**

**Agent A**

Build / Verify / Research

## **Claude**

**Agent B**

Build / Verify / Research

Trao đổi kết quả và phản biện qua artifact

**Shared Workspace & Validation Engine**

Shared context

Git worktrees

Quality gates

Research ledger

## **2.1. Phân chia trách nhiệm mới**

| Thành phần                | Trách nhiệm                                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------------- |
| **Builder**               | Hiểu yêu cầu, lập kế hoạch, thực thi, viết code, nghiên cứu, sửa lỗi                                |
| **Verifier**              | Kiểm tra kế hoạch khi cần, phản biện, tìm lỗi, kiểm chứng kết quả                                   |
| **AgentDuo Orchestrator** | Phân việc, kiểm tra schema, chạy test, quản lý trạng thái, retry, merge, ngân sách, báo cáo tiến độ |
| **User**                  | Đặt mục tiêu và quyết định những vấn đề thực sự quan trọng                                          |

Builder và Verifier không phải chức danh cố định. Chúng là hai khả năng mà Codex và Claude có thể đảm nhận luân phiên.

Ví dụ, Claude viết code thì Codex review. Codex thực hiện task khác thì Claude review. Trong research, Codex có thể khảo sát tài liệu trong khi Claude khảo sát một hướng độc lập; sau đó hai bên kiểm chứng chéo.

Điều này còn khắc phục một hạn chế của Team hiện tại: dev senior và dev mid đều mặc định sử dụng Claude, nên một số lượt review không tận dụng được góc nhìn từ hai họ mô hình khác nhau.

## **2.2. Ba mức độ xử lý tự động**

Tôi khuyên bạn thêm ba execution profile, dùng chung cho cả Team và Research.

**Fast — Ưu tiên tốc độ**

Sửa lỗi nhỏ, thay đổi UI đơn giản, tìm hiểu code, khảo sát sơ bộ.

Một agent thực thi, AgentDuo kiểm tra. Agent thứ hai chỉ tham gia nếu cần.

**Balanced — Cân bằng**&#x20;

Đề xuất mặc định



Phát triển tính năng, refactor, nghiên cứu thông thường.

Một agent thực thi, agent còn lại kiểm chứng độc lập. Sửa lỗi có giới hạn.

**Deep — Ưu tiên chất lượng**

Kiến trúc lớn, bảo mật, migration, nghiên cứu khoa học, paper.

Hai agent phân tích độc lập, kiểm chứng chéo, tăng số gate và ngân sách khi cần.

AgentDuo nên tự lựa chọn profile dựa trên độ phức tạp, rủi ro, khả năng kiểm chứng và ngân sách. Người dùng vẫn có thể ghi đè lựa chọn, nhưng không nên được bỏ qua các gate bắt buộc về bảo mật hoặc tính toàn vẹn dữ liệu.

Đây cũng phù hợp với hướng dẫn xây dựng agent của OpenAI và Anthropic: bắt đầu bằng workflow đơn giản, chỉ bổ sung xử lý song song và các vòng phản biện khi chúng đem lại lợi ích thực sự.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://openai.com\&sz=32)

OpenAI+1



# **3. Pipeline mới cho Team Mode**

## **3.1. So sánh pipeline**

### **Hiện tại**

PM Intake

Brief Approval

Techlead Planning

PM Review

Plan Approval

Dev Execution

Code Review

QA Testing

Integration

PM Acceptance

Apply

### **Đề xuất**

**Understand**

Brief + Plan

**Execute**

Code + Tests

**Verify**

Automated gates + Cross-review

**Deliver**

Integrate + Approve + Apply

Từ 7 phase chính trong tài liệu, tôi đề xuất rút gọn còn 4 phase. Các kiểm tra quan trọng vẫn tồn tại bên trong từng phase, nhưng không nhất thiết phải tạo thêm một lượt gọi AI riêng.

## **3.2. Phase 1 — Understand**

**Gộp PM Intake, Techlead Planning và PM Plan Review.**

Builder nhận yêu cầu, khảo sát repository và trả về một artifact duy nhất chứa mục tiêu, phạm vi, tiêu chí nghiệm thu, kế hoạch thực hiện, task dependencies và rủi ro.

AgentDuo tự kiểm tra các điều kiện có thể kiểm tra bằng code, chẳng hạn task ID hợp lệ, dependency không bị vòng lặp, mọi tiêu chí nghiệm thu đều được liên kết với task.

Verifier chỉ cần kiểm tra plan nếu có thay đổi kiến trúc, nhiều module phụ thuộc nhau, rủi ro cao hoặc quyết định khó đảo ngược. Việc kiểm tra ngữ nghĩa về phạm vi và tính hợp lý của plan không thể thay thế hoàn toàn bằng schema validation.

Với task đơn giản và đã được người dùng cho phép tự thực thi, Builder có thể lập kế hoạch rồi làm ngay. Với task lớn, người dùng chỉ cần duyệt brief và plan cùng một lần.

## **3.3. Phase 2 — Execute**

Không phải lúc nào cũng cần dev senior, dev mid và QA riêng biệt.

AgentDuo tạo task graph, xác định những task không phụ thuộc nhau rồi giao cho các agent còn rảnh.

Ví dụ: phát triển tính năng quản lý tài khoản

**T1 — Thiết kế interface chung**

**Claude**

T2 — Backend API

T3 — Backend tests

**Codex**

T4 — Frontend UI

T5 — Frontend tests

&#x20;Cross-review khi cả hai hoàn thành

**AgentDuo — Integration & Tests**

Mỗi agent chịu trách nhiệm viết code và test cho phần mình đảm nhận. Đối với tính năng rủi ro cao, agent còn lại sẽ viết thêm acceptance tests độc lập dựa trên yêu cầu, tránh tình trạng code sai nhưng test vẫn pass vì cả hai cùng dựa trên một giả định sai.

Giữ Git worktree riêng và tránh giao hai agent cùng sửa một khu vực code.

## **3.4. Phase 3 — Verify**

Đây là nơi có thể tiết kiệm đáng kể số lượt gọi agent.

Thay vì:

`Dev → Reviewer → QA → Techlead → Dev → Reviewer → QA`

Hãy sử dụng:

**Builder hoàn thành**

**Automatic Gates**

Build · Lint · Type check · Test

Fail ↓

Builder sửa lỗi

Chạy lại gate

Pass ↓

Cross-review

Agent còn lại kiểm tra

**Không còn lỗi blocking**

Merge và chạy integration gates.

**Có lỗi blocking**

Gửi toàn bộ findings hợp lệ cho Builder sửa trong một lượt.

**Lỗi lặp lại hoặc hết ngân sách**

Đổi agent xử lý hoặc escalate.

Không cần trả tiền cho một lượt AI chỉ để kết luận test pass hay fail nếu exit code và test report đã cho biết điều đó.

Verifier tập trung vào những vấn đề mà công cụ tự động khó phát hiện: logic nghiệp vụ sai, acceptance criteria chưa đáp ứng, lỗ hổng bảo mật, race condition, thiếu test quan trọng.

Những góp ý về phong cách code hoặc tối ưu ngoài phạm vi không được phép giữ pipeline lại.

## **3.5. Phase 4 — Deliver**

AgentDuo tự tổng hợp các task đã hoàn thành, thay đổi code, kết quả test, các lỗi còn tồn tại và diff cuối cùng thành báo cáo. Không cần gọi PM để viết lại toàn bộ thông tin này.

Giữ nguyên cơ chế APPLY, backup ref và undo của bạn. Chỉ apply đúng phiên bản đã vượt qua integration gates, sau khi người dùng phê duyệt hoặc theo quyền apply đã cấp trước đó.

# **4. Pipeline mới cho Research Mode**

Research là chế độ có tiềm năng tối ưu lớn hơn Team. Hiện tại critic phải tham gia kiểm statement, gap, novelty, ranking, plan, contract, asset, dev round, confirm, evidence, paper và reviewer response. Advisor cũng phải có lượt gọi riêng ở nhiều mốc.&#x20;

team-research-roles.md



Pipeline này phù hợp với nghiên cứu khoa học nghiêm ngặt, nhưng không phải mọi yêu cầu nghiên cứu đều cần quy trình tương đương một hội nghị khoa học.

Tôi đề xuất Research Mode có một engine chung, với ba đích đến:

| Research goal   | Đầu ra                                               |
| --------------- | ---------------------------------------------------- |
| **Survey**      | Tổng quan tài liệu, nguồn, gap và đề xuất            |
| **Experiment**  | Giả thuyết, thí nghiệm, kết quả và kết luận          |
| **Publication** | Nghiên cứu hoàn chỉnh, paper và peer review mô phỏng |

Như vậy, người dùng có thể chọn mục tiêu cuối cùng ngay từ đầu, thay vì phải điều hướng qua từng phase.

## **4.1. Pipeline Research tổng thể**

01

**Define**

Research question + Scope + Evidence criteria

Output: Research brief

02

**Discover**

Codex và Claude khảo sát song song

Output: Verified sources + Gaps + Ideas

↳ Có thể kết thúc nếu goal = Survey

03

**Design**

Gộp plan và experiment contract

Output: Locked protocol + Evaluator

04

**Experiment**

Screen → Develop → Confirm → Audit

Output: Verified results + Verdict

↳ Có thể kết thúc nếu goal = Experiment

05

**Publish**

Write → Validate → Independent review

Output: Report / Paper

## **4.2. Discover — Tối ưu khảo sát tài liệu**

Hiện tại:

```
Topic
  → Scout
  → Source resolution
  → Statement review
  → Gap generation
  → Gap review
  → Idea generation
  → Novelty check
  → Ranking
  → Duel
  → Shortlist
```

Đề xuất:

```
Define search scope
        ↓
Codex Research ║ Claude Research
        ↓
Source resolution + Deduplication
        ↓
Cross-verification theo nhóm bằng chứng
        ↓
Synthesize gaps + Ideas
        ↓
Validate shortlist
```

Codex và Claude khảo sát những hướng khác nhau để tránh lặp lại công việc. AgentDuo dùng DOI, arXiv ID, URL chuẩn hóa để loại bỏ nguồn trùng lặp, lưu kết quả tra cứu và tái sử dụng nội dung nguồn đã tải.

Thay vì lập job riêng cho từng claim, hãy gom các claim có chung nguồn hoặc cùng chủ đề thành một evidence bundle để kiểm chứng trong một lượt. Nếu code hiện tại đã batch các statement thì giữ cơ chế đó và tối ưu phần context, không cần viết lại.

Các claim quan trọng và kết luận về novelty vẫn phải được đối chiếu nguồn. Chỉ kiểm chứng theo mẫu đối với thông tin phụ trong khảo sát sơ bộ, đồng thời đánh dấu những thông tin chưa được xác minh. Không được biến thông tin chưa kiểm chứng thành bằng chứng khoa học.

| Hạng mục                | Hiện tại   | Balanced đề xuất                                  |
| ----------------------- | ---------- | ------------------------------------------------- |
| Topic tối đa            | 5          | 3, mở rộng khi thiếu dữ liệu                      |
| Ý tưởng tối đa mỗi vòng | 12         | 6                                                 |
| Shortlist               | 5          | 3                                                 |
| Vòng tạo ý tưởng        | 2          | 1, thêm nếu cần                                   |
| Đấu lại ý tưởng         | 2 cặp      | Chỉ khi có bất đồng ảnh hưởng lựa chọn            |
| Ranking                 | Hai critic | Một lượt đánh giá chính, đánh giá thứ hai khi cần |

Không cần tạo thật nhiều ý tưởng rồi tiêu tốn thêm token để loại bỏ chúng. Quan trọng hơn là chọn được một hướng có giá trị và có khả năng kiểm chứng.

## **4.3. Design — Gộp Plan và Contract**

Hiện tại PI viết plan ở phase 1, sau đó viết contract và evaluator ở phase 2; cả plan và contract đều có vòng critic riêng.

Tôi đề xuất gộp thành một `ResearchProtocol`, bao gồm:

```
hypothesis: ...
research_questions: ...
success_criteria: ...
failure_criteria: ...
baselines: ...
datasets: ...
splits: ...
metrics: ...
seeds: ...
evaluation_rules: ...
compute_budget: ...
```

Builder thiết kế protocol và evaluator. Verifier trên CLI còn lại kiểm tra yếu tố gây nhiễu, baseline, metric, nguy cơ data leakage, khả năng tái lập kết quả.

Sau khi được duyệt, AgentDuo khóa protocol và evaluator trước khi chạy thí nghiệm.

Engineer thực hiện thí nghiệm vẫn không được sửa evaluator. Dù giảm số role, cần giữ quyền truy cập riêng theo từng capability và session để không làm mất tính độc lập trong kiểm chứng.

## **4.4. Experiment — Tối ưu chi phí chạy thí nghiệm**

Tôi sẽ sử dụng cơ chế **progressive evaluation**: chỉ đầu tư tài nguyên lớn cho những ứng viên có triển vọng.

Chiến lược sàng lọc thí nghiệm

Smoke test

Kiểm tra môi trường, dữ liệu, code

Small-scale dev

Chạy thử chi phí thấp

Full dev evaluation

Đánh giá ứng viên triển vọng

Multi-seed validation

Kiểm tra độ ổn định trên tập dev

Confirm

Ứng viên đã khóa trên tập test

Chiều rộng minh họa số ứng viên giảm dần, không phải tỷ lệ đo thực tế.

AgentDuo tự loại các ứng viên không đạt tiêu chí sàng lọc đã định trước, thay vì gọi critic đọc toàn bộ code và log của mọi ứng viên.

Critic tập trung kiểm tra các ứng viên có khả năng được chọn, trường hợp kết quả bất thường và những thay đổi có ảnh hưởng đến tính hợp lệ của thí nghiệm.

**Trước và sau confirm vẫn cần audit độc lập.** Giữ tập test được niêm phong trong quá trình develop, giữ nguyên quy tắc verdict của contract, và không tự cho phép deviation sau khi đã xem kết quả test.

Đề xuất giảm `dev_patience` từ 3 xuống 2 ở Balanced, đồng thời bổ sung giới hạn tổng số vòng dev, tổng thời gian compute và ngân sách trên mỗi thí nghiệm. Chỉ dùng patience là chưa đủ vì mỗi cải thiện nhỏ có thể kéo dài quá trình.

## **4.5. Publish — Tối ưu quy trình viết paper**

Pipeline paper hiện tại bao gồm nhiều bước giống quá trình nộp một bài báo thực sự: internal review, reviewer 1, reviewer 2, area chair, author response, rereview, meta-review, phân loại góp ý và rewrite.

Tôi sẽ tách thành hai mức:

|                          | Standard publication          | Conference simulation                |
| ------------------------ | ----------------------------- | ------------------------------------ |
| Viết paper               | Builder                       | PI capability                        |
| Kiểm citation và số liệu | AgentDuo                      | AgentDuo                             |
| Kiểm LaTeX               | AgentDuo                      | AgentDuo                             |
| Review độc lập           | 1 reviewer                    | 2 reviewer trở lên nếu được cấu hình |
| Author response          | Không bắt buộc                | Có                                   |
| Area chair               | Không                         | Có                                   |
| Rereview                 | Chỉ kiểm phần sửa quan trọng  | Có                                   |
| Rewrite                  | 1 lượt mặc định, thêm khi cần | Theo ngân sách                       |

Conference simulation nên là tính năng chuyên sâu, chỉ chạy khi người dùng thật sự cần mô phỏng quá trình nộp hội nghị.

Các cơ chế `\cite`, `\res`, `\ev`, ledger bằng chứng và chặn xuất bản khi còn lỗi E đã xác minh của AgentDuo hiện tại rất tốt. Tôi sẽ giữ nguyên chúng.&#x20;

team-research-roles.md

team-research-roles.md



# **5. Những tối ưu dùng chung cho cả hai chế độ**

Đây là phần tôi cho rằng sẽ tạo ra giá trị lớn nhất về lâu dài cho AgentDuo.

## **5.1. Shared Context — Không để agent liên tục đọc lại thông tin**

Hiện tại mỗi task, review và nhiều hoạt động research sử dụng session riêng. Việc này giúp cách ly công việc, nhưng có thể làm tăng chi phí đọc lại context.

Tôi đề xuất một Shared Workspace có cấu trúc:

```
.agentduo/
├── context/
│   ├── PROJECT.md
│   ├── BRIEF.json
│   ├── STATE.json
│   ├── DECISIONS.json
│   └── ACTIVE_RULES.md
├── artifacts/
│   ├── plans/
│   ├── findings/
│   ├── results/
│   └── evidence/
└── sessions/
    ├── codex/
    └── claude/
```

Mỗi lượt gọi agent chỉ cần nhận phần context liên quan đến nhiệm vụ, artifact cần xử lý và những thay đổi mới kể từ lượt trước.

Không truyền toàn bộ lịch sử giao tiếp giữa Codex và Claude vào mọi prompt.

| Context         | Chiến lược                                  |
| --------------- | ------------------------------------------- |
| Project context | Cache và tái sử dụng                        |
| Brief           | Khóa theo phiên bản                         |
| Task context    | Chỉ tải phần liên quan                      |
| Code review     | Diff, acceptance criteria và code liên quan |
| Research        | Evidence bundle theo chủ đề                 |
| Test log        | Trích lỗi, giữ raw log để truy xuất         |
| RULES.md        | Giữ lịch sử, tạo bản active rules ngắn gọn  |

Tái sử dụng session cho những công việc tiếp nối nhau, nhưng vẫn tạo session độc lập cho các lượt review cần tránh thiên kiến và những hoạt động có yêu cầu phân tách quyền truy cập.

## **5.2. Structured Handoff — Giao tiếp có mục đích**

Tôi không khuyên để hai agent trò chuyện tự do với nhau cho đến khi đạt đồng thuận. Điều đó có thể tạo ra rất nhiều lượt trao đổi không cần thiết.

Mỗi lần giao tiếp nên có một mục đích và một điều kiện kết thúc rõ ràng.

Ví dụ message từ Verifier gửi cho Builder:

```
{
  "type": "review",
  "task_id": "T3",
  "artifact_version": "v2",
  "status": "changes_required",
  "findings": [
    {
      "severity": "high",
      "file": "src/auth.ts",
      "line": 42,
      "requirement": "AC2",
      "issue": "Missing token expiration check",
      "expected": "Reject expired tokens"
    }
  ],
  "next_action": "fix"
}
```

Builder nhận kết quả này, sửa tất cả lỗi liên quan trong cùng một lượt. Verifier ở lượt sau chỉ cần kiểm tra phần đã thay đổi và những khu vực bị ảnh hưởng.

**AgentDuo nên điều phối agent thông qua artifact và event, thay vì thông qua một chuỗi hội thoại dài.**

## **5.3. Intelligent Router — Chọn cách phối hợp phù hợp**

Không nên cố định Claude luôn code hay Codex luôn quản lý.

| Tình huống                     | Routing strategy                |
| ------------------------------ | ------------------------------- |
| Task nhỏ, kiểm chứng dễ        | Single agent                    |
| Task thông thường              | Builder → Verifier              |
| Các task độc lập               | Parallel execution              |
| Bài toán kiến trúc phức tạp    | Independent proposals → Compare |
| Agent sửa lỗi không thành công | Switch agent                    |
| Hai agent bất đồng             | Dựa vào test và bằng chứng      |
| Bất đồng không thể kiểm chứng  | Escalate đến user               |
| Lỗi môi trường đã biết         | AgentDuo xử lý theo rule        |

AgentDuo có thể ghi nhận tỷ lệ thành công, chi phí, tốc độ và chất lượng của từng model trên từng loại task. Sau đó ưu tiên model có hiệu suất tốt hơn dựa trên dữ liệu thực tế của app, thay vì cố định theo giả định model nào giỏi hơn.

## **5.4. Adaptive Effort — Phân bổ khả năng suy luận**

Không cần mọi lượt gọi đều sử dụng senior model hoặc effort cao.

Low effort

Phân loại, tóm tắt, sửa schema, tác vụ đơn giản

Medium effort

Coding, debugging, khảo sát tài liệu, review thông thường

High effort

Kiến trúc, bảo mật, thuật toán, research protocol, lỗi khó

Minh họa mức phân bổ effort, không phải lượng token cố định.

Nếu task thất bại, hệ thống có thể nâng effort hoặc đổi agent. Không nên lập tức gọi thêm PM, Techlead hay Critic để xử lý mọi thất bại nhỏ.

## **5.5. Global Budget — Chống vòng lặp vô hạn**

Hiện tại bạn có nhiều giới hạn cục bộ, nhưng một số bộ đếm được reset sau khi PM trả lời hoặc bắt đầu vòng mới.

Tôi đề xuất bổ sung giới hạn tổng cho cả run.

```
Run Budget
 ├── Agent invocations
 ├── Token / Usage budget
 ├── Wall-clock time
 ├── Compute hours
 ├── Repair attempts
 └── User interruptions
```

Mọi retry, session recovery, review và escalation có gọi AI đều phải tính vào ngân sách này.

Khi cùng một lỗi blocking xuất hiện lại sau khi sửa, AgentDuo nên đổi chiến lược hoặc đổi agent, không tiếp tục retry với prompt tương tự. Khi hết ngân sách mà vẫn còn lỗi blocking, phải dừng và báo trạng thái chưa hoàn thành, thay vì tự động cho qua.

# **6. Cấu hình mặc định tôi đề xuất**

Đây là bộ thông số khởi điểm cho engine mới, không phải giới hạn đã được benchmark.

| Thông số                   | Fast      | Balanced       | Deep                             |
| -------------------------- | --------- | -------------- | -------------------------------- |
| Plan versions tối đa       | 1         | 2              | 3                                |
| Lượt AI review tối đa/task | 1 nếu cần | 2              | 3                                |
| Lượt sửa lỗi tối đa/task   | 1         | 2              | 3                                |
| Agent jobs song song       | 1–2       | 2–3            | 3 trở lên nếu đủ tài nguyên      |
| Review chéo                | Khi cần   | Mặc định       | Bắt buộc với artifact quan trọng |
| Dual planning              | Không     | Khi rủi ro cao | Khi cần quyết định lớn           |
| Dev patience               | 1         | 2              | 3                                |
| Conference simulation      | Không     | Tùy chọn       | Tùy chọn                         |
| `until_agreed`             | Không     | Không mặc định | Có giới hạn tổng                 |

## **Những gì có thể tối ưu ngay mà chưa cần viết lại engine**

Dựa trên các config key trong tài liệu bạn gửi, tôi sẽ thử những thay đổi sau trước:

| Config key                         | Hiện tại | Thử nghiệm |
| ---------------------------------- | -------- | ---------- |
| `limits.max_planning_rounds`       | 4        | 2          |
| `team.limits.max_review_rounds`    | 3        | 2          |
| `team.limits.max_task_attempts`    | 3        | 2          |
| `research.limits.max_topics`       | 5        | 3          |
| `research.limits.max_ideas`        | 12       | 6          |
| `research.limits.shortlist`        | 5        | 3          |
| `research.limits.max_plan_rounds`  | 3        | 2          |
| `research.limits.dev_patience`     | 3        | 2          |
| `research.limits.max_paper_rounds` | 3        | 2          |

Lưu ý `limits.max_planning_rounds` được dùng chung với pipeline khác, còn `team.limits.max_task_attempts` cũng ảnh hưởng đến integration. Cần kiểm tra tác động trước khi đổi mặc định toàn app. Các giới hạn thay đổi chỉ áp dụng cho run mới theo tài liệu hiện tại.&#x20;

team-research-roles.md

team-research-roles.md



Việc thay đổi config này sẽ giảm khả năng pipeline kéo dài, nhưng **không giải quyết được vấn đề nhiều tầng điều phối**. Muốn tối ưu triệt để vẫn cần thay đổi engine.

# **7. Hiệu quả có thể đạt được**

Lấy ví dụ một Team run chỉ có một task, không phát sinh lỗi, giả sử mỗi hoạt động AI dưới đây là một lượt gọi riêng.

## **So sánh số lượt gọi agent**

Pipeline hiện tại

# **9**

lượt gọi

Pipeline đề xuất

# **3**

lượt gọi

9

3

Lượt gọi bổ sung trong pipeline mới

Không phát sinh

Thêm review kế hoạch

Thêm một lượt sửa và review lại

Thêm review kế hoạch, sửa và review lại

Giảm số lượt gọi theo kịch bản

# **67%**

Ba lượt cơ sở của pipeline mới: lập brief và plan, thực thi, kiểm chứng chéo. Gate tự động và báo cáo không tính là lượt gọi AI.

Đây chỉ là mô hình minh họa. Số lượt gọi CLI thực tế, token, chi phí và thời gian chưa chắc giảm theo cùng tỷ lệ, vì mỗi lượt có thể bao gồm nhiều hoạt động nội bộ.

Tôi khuyên bạn bổ sung một AgentDuo Performance Dashboard để đo trước và sau khi thay đổi.

| Metric                   | Ý nghĩa                                  |
| ------------------------ | ---------------------------------------- |
| Agent calls/run          | Số lượt gọi agent                        |
| Coordination ratio       | Tỷ lệ tài nguyên dành cho điều phối      |
| Context tokens           | Chi phí đọc lại context nếu CLI cung cấp |
| Time to completion       | Thời gian hoàn thành, P50/P95            |
| First-pass rate          | Tỷ lệ đạt yêu cầu ngay lần đầu           |
| Retry rate               | Tỷ lệ phải sửa hoặc chạy lại             |
| User interruptions       | Số lần phải hỏi người dùng               |
| Escaped defects          | Lỗi lọt qua kiểm tra                     |
| Verified evidence rate   | Tỷ lệ bằng chứng được kiểm chứng         |
| Cost per successful task | Chi phí trên mỗi task hoàn thành đúng    |

Nên chạy benchmark trên cùng một tập task với ba phiên bản: single agent, pipeline hiện tại và pipeline Adaptive Dual-Agent. Không chỉ đo tốc độ mà còn đo chất lượng đầu ra. Nếu nhanh hơn nhưng lỗi lọt qua nhiều hơn thì chưa phải là tối ưu thành công.

# **8. Thứ tự triển khai tôi khuyên dùng**

Không cần đập bỏ toàn bộ hệ thống hiện tại.

1

**Simplify**

Gộp PM + Techlead và Advisor + PI ở phần điều phối. Giảm báo cáo LLM. Gom các lượt phê duyệt không cần thiết.

2

**Optimize**

Shared Context, Structured Handoff, batch review, deterministic gates và Global Budget.

3

**Adaptive Engine**

Fast / Balanced / Deep, dynamic routing, cross-model review và tự điều chỉnh effort.

4

**Research Optimization**

Evidence bundle, progressive evaluation, hợp nhất plan–contract và conference simulation tùy chọn.

5

**Benchmark**

So sánh engine cũ và mới, giữ legacy engine để đối chiếu và rollback.

Phần đánh giá này dựa trên tài liệu mô tả pipeline bạn gửi, chưa phải audit trực tiếp source code, system prompt, scheduler hay log sử dụng token của AgentDuo. Vì vậy, các bottleneck là nhận định về kiến trúc và các thông số mới là đề xuất để thử nghiệm, không phải kết quả đo thực tế.

# **9. Kiến trúc AgentDuo V2 mà tôi lựa chọn**

# **AgentDuo V2**

Adaptive Dual-Agent Architecture

**Team Mode**

**Research Mode**

## **Unified Orchestration Engine**

Router

Scheduler

Budget

Context

Validation

Recovery

**Codex**

Dynamic capability

**Claude**

Dynamic capability

Cross-verification

**Fast**

**Balanced**

**Deep**

Nếu đây là sản phẩm của tôi, tôi sẽ chọn **Balanced làm mặc định**, giữ Team và Research là hai workflow chuyên biệt nhưng sử dụng chung một Orchestration Engine.

Vẫn cho phép cấu hình nhiều role và session chuyên biệt khi thực sự cần, nhưng không bắt mọi yêu cầu phải trải qua toàn bộ hệ thống phân cấp đó.

Triết lý cốt lõi của AgentDuo nên là:

- **Code điều phối, AI suy luận.**
- **Một AI thực hiện, một AI kiểm chứng.**
- **Công việc độc lập thì chạy song song.**
- **Chỉ tăng độ phức tạp khi cần thiết.**
- **Dựa vào bằng chứng để kết thúc, không dựa vào số vòng hội thoại.**

Giá trị khác biệt của AgentDuo không nên nằm ở việc mô phỏng một công ty có nhiều nhân viên AI, mà nằm ở khả năng khiến **Codex và Claude phối hợp để đạt kết quả tốt hơn khi chúng hoạt động riêng lẻ, với mức chi phí bổ sung thấp nhất có thể.**