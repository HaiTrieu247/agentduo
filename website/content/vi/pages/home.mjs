import { flowFigure } from "../../../lib/figures.mjs";

export const FLOW = {
  label: "Pipeline với các agent mặc định: Claude Code là builder, Codex là verifier. Chế độ quyết định verifier có viết kế hoạch riêng, kiểm tra kế hoạch và review code hay không; mỗi bên đều có thể giao cho CLI còn lại.",
  plan: { title: "Lập kế hoạch và kiểm tra", back: "kế hoạch cần gộp, hoặc yêu cầu thay đổi: quay lại Plan" },
  build: { title: "Triển khai và kiểm chứng", back: "có phát hiện chặn: một vòng sửa" },
  steps: [["Plan", "Claude Code"], ["Proposal", "Codex, chế độ deep"], ["Plan check", "Codex, theo chế độ"], ["Implement", "Claude Code"], ["Verify", "gate của bạn"], ["Review", "Codex, theo chế độ"]],
  handoff: "kế hoạch cuối cùng: builder triển khai nó",
  done: "Các gate bắt buộc đạt, không còn phát hiện chặn, được duyệt: xong. Bạn review và commit.",
  legend: ["Codex (verifier)", "Claude Code (builder)", "lệnh của bạn (tùy chọn)"],
  motion: ["Tạm dừng hiệu ứng", "Chạy hiệu ứng"],
};

export default ({ c, link, btn, code, table }, d) => ({
  htmlTitle: "AgentDuo: Codex và Claude Code kiểm tra công việc của nhau",
  title: "Để Codex và Claude Code kiểm tra công việc của nhau",
  description: "AgentDuo kết nối Codex và Claude Code: một bên lập kế hoạch và triển khai, bên kia kiểm tra kế hoạch và review code. Có ứng dụng desktop, lệnh terminal và tiện ích VS Code.",
  lead: `<div class="lead"><p>AgentDuo kết nối hai CLI lập trình mà bạn vốn đang dùng. Claude Code lập kế hoạch rồi triển khai; Codex kiểm tra kế hoạch khi tác vụ cần và review diff. Bạn thấy mọi lần bàn giao và đưa ra những quyết định cần đến con người.</p></div>`,
  actions: `<div class="actions">${btn("download", d.release ? `Tải AgentDuo ${d.release.version}` : "Tải về", true)}${btn("learn", "Bắt đầu")}</div>
<p class="hero-meta">Ứng dụng desktop cho macOS, Windows và Linux, lệnh ${c("duo")} cho terminal, và tiện ích VS Code. Miễn phí và mã nguồn mở; bạn tự dùng tài khoản Claude Code và Codex của mình.</p>`,
  visual: flowFigure(FLOW),
  sections: [
    {
      id: "why",
      title: "Hai agent mang lại những gì một agent không có",
      html: `<ul class="benefits">
<li><strong>Có kế hoạch trước khi viết mã</strong>Claude Code viết mục tiêu, phạm vi, các bước, tiêu chí chấp nhận và rủi ro, và AgentDuo dựa vào đó để chọn mức độ kỹ lưỡng. Codex kiểm tra kế hoạch có rủi ro trước khi bất kỳ tệp nào bị thay đổi, và với tác vụ lớn hoặc rủi ro thì viết một kế hoạch riêng để Claude Code gộp vào.</li>
<li><strong>Người đọc thứ hai cho diff</strong>Verifier nhận diff thật của workspace giữa các snapshot, không phải bản tóm tắt của builder, và báo các phát hiện theo mức độ nghiêm trọng. Chỉ tác vụ nhỏ mà test của bạn kiểm chứng được mới bỏ qua bước này, trừ khi có lý do cần review.</li>
<li><strong>Kiểm tra của bạn, không phải lời của agent</strong>Thêm lệnh của riêng bạn làm gate (${c("npm test")}, một linter). Chúng chạy sau mỗi vòng triển khai, kết quả được gửi cho cả hai agent và có sức quyết định ngang với bản review.</li>
<li><strong>Bạn quyết định những gì cần con người quyết định</strong>Khi hết số vòng sửa, một agent bị chặn, hoặc có phát hiện nghiêm trọng, lượt chạy sẽ dừng và hỏi bạn: tiếp tục, sửa lại kèm ghi chú, hoặc hủy.</li>
<li><strong>Không có quy tắc mới để phải tin</strong>AgentDuo chỉ truyền các cờ mà giao thức của nó cần. Mỗi agent được phép làm gì là do cài đặt CLI của chính nó và ${c("AGENTS.md")} hoặc ${c("CLAUDE.md")} trong repository của bạn.</li>
<li><strong>Không có gì được commit thay bạn</strong>Các thay đổi nằm lại trong working tree. Xem lại bằng ${c("git diff")} hoặc màn hình diff, rồi tự commit.</li>
</ul>`,
    },
    {
      id: "how-they-work-together",
      title: "Hai agent phối hợp như thế nào",
      html: `<p class="band-lead">Một agent xây dựng, agent kia kiểm chứng. Một lượt chạy pipeline có hai giai đoạn, và chế độ của nó (fast, balanced hoặc deep, chọn từ kế hoạch đầu tiên) quyết định mỗi giai đoạn được kiểm tra kỹ đến đâu.</p>
<div class="split">
<div>
<p><strong>Lập kế hoạch và kiểm tra.</strong> Claude Code (builder) viết kế hoạch, và AgentDuo chọn chế độ từ kế hoạch đó. Khi kế hoạch nêu một vùng rủi ro hoặc tác vụ lớn, Codex (verifier) đối chiếu kế hoạch với repository rồi duyệt hoặc yêu cầu thay đổi; với tác vụ deep, Codex viết trước một kế hoạch của riêng nó để Claude Code gộp vào. Nếu không, kế hoạch đi thẳng sang triển khai. Nếu không có kế hoạch nào được duyệt trong số phiên bản của chế độ (mặc định 1 đến 3), lượt chạy sẽ hỏi bạn.</p>
</div>
<div>
<p><strong>Triển khai và kiểm chứng.</strong> Claude Code xây dựng theo kế hoạch cuối, trong chính session đã lập kế hoạch. Các gate của bạn chạy, nếu bạn có cấu hình. Codex review diff; Claude Code trả lời mọi phát hiện chặn trong một vòng sửa, tối đa số vòng sửa của chế độ (mặc định 1 đến 3). Nếu vòng sửa giậm chân tại chỗ, hai bên đổi vai một lần.</p>
</div>
</div>
<p>Mỗi agent là một tiến trình CLI thật với cài đặt của bạn, do AgentDuo chạy trong workspace của bạn. CLI nào đảm nhận bên nào là tùy chỉnh được: bạn có thể cho Codex làm builder và Claude Code làm verifier. ${link("docs/concepts", "Đọc cách AgentDuo hoạt động")}.</p>`,
    },
    {
      id: "team-and-research",
      title: "Khi hai agent chưa đủ: một team hoặc một nhóm research",
      html: `<p class="band-lead">Ngoài pipeline, AgentDuo có thể giao một yêu cầu cho cả một nhóm agent trên cả hai CLI. Bạn chỉ nói chuyện với một agent trong số đó, và các quyết định cần đến con người vẫn được đưa đến bạn.</p>
<div class="split">
<div>
<p><strong>Chế độ team.</strong> ${c("/team <request>")} giao một yêu cầu cho một team agent, và bạn chỉ nói chuyện với PM của nó. PM thống nhất một bản brief với bạn, một techlead lập kế hoạch các task, và các thành viên làm việc song song, mỗi người trong một Git worktree riêng bên ngoài thư mục của bạn: worker xây dựng, tester kiểm thử, senior review. Khi bạn chấp nhận kết quả, các tệp đã đổi được ghi vào thư mục của bạn, chưa commit. ${link("docs/team", "Đọc về chế độ team")}.</p>
</div>
<div>
<p><strong>Chế độ research.</strong> ${c("/research <question>")} giao một câu hỏi nghiên cứu cho một team research, và bạn chỉ nói chuyện với advisor của nó. Các scout khảo sát tài liệu, AgentDuo tự tra cứu từng nguồn, một critic trên CLI còn lại kiểm tra từng nhận định, và các ý tưởng bạn chọn được lập kế hoạch. Giai đoạn 1 kết thúc bằng một hồ sơ (dossier) trong thư mục của bạn; thí nghiệm và bài báo chỉ tiếp theo khi bạn đồng ý. ${link("docs/research", "Đọc về chế độ research")}.</p>
</div>
</div>`,
    },
    {
      id: "interfaces",
      className: "band-wide",
      title: "Ba cách chạy, một engine",
      html: `<p class="band-lead">Ứng dụng desktop, lệnh terminal và tiện ích VS Code chạy cùng một engine, đọc cùng các tệp cấu hình và lưu các lượt chạy trong cùng một thư mục, nên lượt chạy dừng ở nơi này có thể tiếp tục ở nơi khác.</p>
<div class="interfaces">
<div class="interface"><h3>Ứng dụng desktop</h3><p>Một cửa sổ với các dự án và cuộc trò chuyện của bạn, chat ba bên, bảng kiểm tra cho kế hoạch, diff và các lần kiểm tra, cùng Settings. Trò chuyện mà không cần mở thư mục; mở một dự án khi bạn muốn làm việc với mã.</p><p class="needs">Cần cài Claude Code và Codex và đã đăng nhập. Không cần cài Node riêng.</p><p>${link("learn/desktop", "Bắt đầu với ứng dụng desktop")}</p></div>
<div class="interface"><h3>Terminal: ${c("duo")}</h3><p>Cuộc trò chuyện ngay trong terminal với màn hình trực tiếp của cả hai agent, cùng các lệnh cho script và CI: ${c('duo "<task>"')}, ${c("duo resume")}, ${c("duo status")}.</p><p class="needs">Cần Node.js 22.12 trở lên: ${c("npm i -g agentduo")}.</p><p>${link("learn/cli", "Bắt đầu trong terminal")}</p></div>
<div class="interface"><h3>Tiện ích VS Code</h3><p>Mỗi cuộc trò chuyện nằm trong một tab của trình soạn thảo, quyết định và yêu cầu cấp quyền hiện phía trên ô soạn tin, và các thay đổi của lượt chạy xem trong trình soạn diff của VS Code.</p><p class="needs">Cần VS Code 1.95 trở lên và Node.js 22.12 trở lên.</p><p>${link("learn/vscode", "Bắt đầu trong VS Code")}</p></div>
</div>`,
    },
    {
      id: "example",
      className: "band-wide",
      title: "Một phiên làm việc trông như thế nào",
      html: `<p class="band-lead">Hỏi một trong hai agent một câu, để cả hai thảo luận, rồi giao tác vụ cho pipeline. Đây là cuộc trò chuyện trong terminal; ứng dụng desktop và tiện ích hiển thị cùng một cuộc trò chuyện.</p>
<div class="split">
<div>
${code(`› /claude What would it take to add refresh tokens here?
  … Claude Code answers, with the whole conversation in context …
› Is that plan safe for the existing sessions?
  … Codex answers, with Claude's answer in its context …
› /discuss Should refresh tokens rotate on every use?
  … one answers, the other reviews until they agree; Codex sums up …
› /pipeline Add refresh tokens as discussed
  … Claude plans and implements, Codex checks the plan and reviews …`, { label: "duo" })}
</div>
<div>
${code(`● PLAN r1  Claude (builder · plan)               52s · Claude 41k tok ($0.21)
  └ Claude → Codex  Plan v1 "Add refresh tokens" · 6 steps · risk areas: security
● PLAN_PROPOSAL r1  Codex (verifier · own plan)  47s · Codex 31k tok
  └ Codex → Claude  The verifier's plan "Refresh tokens" · 5 steps
 PLAN ● › PROPOSAL ✓ › PLAN CHECK › IMPLEMENT › VERIFY › REVIEW    deep · plan 1/3 · fix 0/3`, { label: "Màn hình trực tiếp của một lượt chạy (rút gọn)" })}
<p>Tin nhắn được gửi đến agent có tên dưới ô nhập. ${c("/claude")} và ${c("/codex")} chọn ai trả lời, ${c("/discuss")} để cả hai cùng đưa ra một câu trả lời, và ${c("/pipeline")} chạy toàn bộ quy trình. ${link("docs/conversations", "Tìm hiểu cuộc trò chuyện")}.</p>
</div>
</div>`,
    },
    {
      id: "before-you-start",
      title: "Trước khi bắt đầu",
      html: `${table({
        caption: "AgentDuo cần những gì",
        head: ["Bạn cần", "Vì sao"],
        rows: [
          ["Claude Code CLI, đã đăng nhập", "Claude Code là một trong hai agent. AgentDuo chạy CLI bạn đã cài bằng tài khoản của bạn."],
          ["Codex CLI, đã đăng nhập", "Codex là agent còn lại, cũng được chạy như CLI bạn đã cài bằng tài khoản của bạn."],
          ["Một gói Claude và một gói OpenAI hoặc quyền truy cập API", "AgentDuo không kèm gói đăng ký hay tín dụng API. Mức dùng của mỗi agent được tính vào gói hoặc khóa của chính bạn."],
          ["Git, cho pipeline và team", "Một lượt chạy pipeline snapshot và so sánh diff các tệp của bạn bằng Git: trong repository của bạn, hoặc, ở thư mục không có repository, trong một repository riêng của AgentDuo, nên không cần " + c("git init") + ". Chế độ team cần Git 2.38 trở lên. Trò chuyện và thảo luận không cần Git."],
          ["Node.js 22.12 trở lên, cho terminal và VS Code", "Ứng dụng desktop tự mang runtime cho engine; gói npm và tiện ích dùng Node của bạn."],
        ],
      })}
<div class="actions">${btn("learn/prerequisites", "Kiểm tra bạn cần gì", true)}${btn("download", "Xem mọi bản tải")}</div>`,
    },
  ],
});
