export default ({ c, kbd, link, code, p, ul, table, note }) => ({
  title: "Bắt đầu trong terminal",
  description: "Cài lệnh duo từ npm, thiết lập workspace, chat với cả hai agent, quay lại một cuộc trò chuyện đã lưu, chạy pipeline, team hoặc research, và dùng duo trong script và CI.",
  lead: p(`Gói npm ${c("agentduo")} cài lệnh ${c("duo")}: chat trong terminal với góc nhìn trực tiếp vào cả hai agent, và các lệnh chạy pipeline không cần giám sát. ${c("agentduo")} là cùng một lệnh, dùng khi công cụ khác đã chiếm tên ${c("duo")}.`),
  sections: [
    {
      id: "install",
      title: "Cài đặt",
      html: `${p("Bạn cần Node.js 22.12 trở lên, Git (cho pipeline; không cần kho), và cả hai CLI đã đăng nhập (" + link("learn/prerequisites", "Bạn cần chuẩn bị gì") + ").")}
${code("npm i -g agentduo\nduo --version", { lang: "sh", label: "Terminal" })}`,
    },
    {
      id: "workspace",
      title: "Thiết lập workspace",
      html: `${p("Workspace là thư mục bạn chạy " + c("duo") + " (hoặc thư mục chỉ định bằng " + c("--dir") + "). Nó có thể là thư mục con của một kho: khi đó chỉ thay đổi trong thư mục đó được gửi đến verifier.")}
${code("cd my-project\nduo init\nduo doctor", { lang: "sh", label: "Terminal" })}
${ul([
  `${c("duo init")} tạo ${c(".agentduo/config.yaml")}, trong đó mọi thiết lập đều được comment lại, kèm các gate nó phát hiện được (ví dụ ${c("npm run test")} từ ${c("package.json")}) làm gợi ý. Nó cũng tạo ${c(".agentduo/.gitignore")}, giữ dữ liệu chạy ra khỏi Git, và đề nghị ${c("git init")} khi thư mục chưa phải là kho (pipeline không cần kho: khi đó nó giữ snapshot trong một kho riêng của AgentDuo).`,
  `${c("duo doctor")} kiểm tra Node, Git, cấu hình và cả hai CLI, và không gọi model nào. Nó kết thúc bằng ${c("doctor: ready")} hoặc ${c("doctor: problems found")}.`,
])}`,
    },
    {
      id: "chat",
      title: "Chat với cả hai agent",
      html: `${p("Chạy " + c("duo") + " không kèm tác vụ để mở chat. Dòng dưới ô nhập cho biết tin nhắn của bạn gửi cho ai: Codex trong chat mới, sau đó là người bạn chọn gần nhất.")}
${code(`duo
› What does src/auth do, in two sentences?
› /claude Would you split it differently?
› /discuss Is the token check safe against replay?`, { label: "duo" })}
${ul([
  `${c("/claude <question>")} và ${c("/codex <question>")} hỏi một agent; ${c("/claude")} hoặc ${c("/codex")} đứng một mình sẽ chuyển người nhận cho các tin nhắn tiếp theo. Cả hai agent đều thấy toàn bộ cuộc trò chuyện.`,
  `${c("/discuss <question>")} để cả hai agent cùng tìm ra một câu trả lời, và Codex tổng hợp lại. ${link("docs/discuss", "Thảo luận")}.`,
  `Gõ ${c("/")} mở danh sách lệnh, lọc theo những gì bạn gõ. ${c("/help")} cũng liệt kê chúng.`,
  `${kbd("Esc")} dừng thứ đang chạy. ${c("/quit")} (hoặc ${kbd("Ctrl")}+${kbd("C")} hai lần) để thoát; pipeline đang chạy dừng ở bước hiện tại và vẫn có thể tiếp tục.`,
])}
${p("Mỗi lượt chạy " + c("duo") + " mở một cuộc trò chuyện mới. Để tiếp tục một cuộc đã lưu, kể cả cuộc bắt đầu trong VS Code hay ứng dụng desktop:")}
${code(`duo chat --list
duo chat latest
duo chat 20261208-1015`, { lang: "sh", label: "Terminal" })}
${p(c("duo chat --list") + " liệt kê các cuộc trò chuyện của workspace, mới nhất trước; " + c("duo chat <id>") + " (hoặc phần đầu của một id, hoặc " + c("latest") + ") mở một cuộc, cùng những gì đã nói và session của từng agent. " + link("docs/workspace", "Workspace và cửa sổ") + " giải thích các cửa sổ lần lượt làm việc như thế nào.")}`,
    },
    {
      id: "pipeline",
      title: "Chạy pipeline",
      html: `${p("Trong một thư mục dự án, là kho Git hay không, giao một tác vụ cho toàn bộ workflow:")}
${code("/pipeline Add a --json flag to the export command, with tests", { label: "duo" })}
${p("Claude Code lập kế hoạch và xây dựng, Codex kiểm tra và review, và AgentDuo chọn mức độ kỹ lưỡng từ kế hoạch đầu tiên: " + c("fast") + ", " + c("balanced") + " hoặc " + c("deep") + ". " + c("/pipeline --mode deep <task>") + " để tự chọn chế độ.")}
${p("Góc nhìn trực tiếp hiển thị từng bước, agent đang làm bước đó và những gì các agent chuyển cho nhau. Trong khi chạy, tin nhắn bạn gõ sẽ trở thành ghi chú cho bước tiếp theo. Khi kết thúc, hãy xem lại các thay đổi bằng " + c("git diff") + " và tự commit.")}
${p(link("learn/first-task", "Tác vụ đầu tiên") + " hướng dẫn một lượt chạy hoàn chỉnh; " + link("docs/pipeline", "Pipeline") + " giải thích từng bước.")}`,
    },
    {
      id: "team-research",
      title: "Giao việc cho một team hoặc nhóm research",
      html: `${p("Hai lệnh nữa giao một yêu cầu cho cả một nhóm agent trên cả hai CLI. Bạn chỉ nói chuyện với một agent trong số đó, ngay trong cùng cuộc chat:")}
${code(`/team Add a CSV export to the reports page
/research How can LLM judges be made robust to position bias?`, { label: "duo" })}
${ul([
  `${c("/team <request>")}: một PM hỏi cho đến khi mục tiêu rõ ràng và viết một bản brief để bạn duyệt, một techlead lập kế hoạch các task, và các thành viên xây dựng và kiểm thử chúng trong worktree riêng. Kết quả chỉ được ghi vào thư mục của bạn khi bạn chấp nhận. ${c("/team status")} hiển thị bảng công việc. ${link("docs/team", "Chế độ team")}.`,
  `${c("/research <question>")}: một advisor thống nhất brief với bạn, các scout khảo sát tài liệu, các critic kiểm tra từng nhận định, và giai đoạn 1 kết thúc bằng một hồ sơ (dossier) trong thư mục của bạn. ${c("/research status")} cho biết công việc đang ở đâu. ${link("docs/research", "Chế độ research")}.`,
  `Từ shell, ${c('duo team "<request>"')} và ${c('duo research "<question>"')} mở chat và giao việc ngay.`,
])}`,
    },
    {
      id: "scripts",
      title: "Trong script và CI",
      html: `${p("Đưa cho " + c("duo") + " một tác vụ để chạy pipeline một lần rồi thoát. Khi không có terminal (trong CI, chạy nền, hoặc output được pipe), nó in các dòng văn bản thuần có dấu thời gian.")}
${code(`duo --accept-edits "Fix the failing date test"
echo "exit code: $?"`, { lang: "sh", label: "Terminal" })}
${table({
  caption: "Ý nghĩa của mã thoát",
  head: ["Mã thoát", "Ý nghĩa"],
  rows: [
    ["0", "Lượt chạy đã hoàn tất."],
    ["2", "Lượt chạy đang chờ quyết định của bạn. Trả lời bằng " + c('duo resume --decision resume|revise|abort [--note "..."]') + "."],
    ["1, 3, 130", "Lỗi cấu hình hoặc môi trường, một lượt chạy bị hủy, hoặc một lượt chạy bị dừng có thể tiếp tục. " + link("docs/cli#exit-codes", "Mã thoát") + "."],
  ],
})}
${note(p(`Trong CI không ai trả lời được yêu cầu cấp quyền, nên Claude từ chối các lệnh gọi công cụ mà cài đặt của nó không cho phép. Hãy cho phép trước những gì builder cần: ${link("docs/permissions#unattended", "các lượt chạy không giám sát")}.`))}`,
    },
  ],
  related: ["docs/cli", "docs/slash-commands", "docs/configuration", "troubleshooting"],
  next: p(link("learn/first-task", "Chạy tác vụ đầu tiên của bạn") + " với một test gate, từ đầu đến cuối."),
});
