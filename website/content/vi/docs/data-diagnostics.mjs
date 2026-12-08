export default ({ c, link, code, p, ul, table, note, h3 }) => ({
  title: "Dữ liệu và chẩn đoán",
  description: "AgentDuo lưu lượt chạy, cuộc trò chuyện, lượt chạy team, research và thư mục dữ liệu riêng ở đâu; mỗi tệp của lượt chạy chứa gì; và cách kiểm tra cài đặt bằng duo doctor và Diagnostics.",
  lead: p("Mọi thứ AgentDuo ghi ra đều là tệp thường, bạn đọc được: trong thư mục runs của workspace (kế hoạch, review, báo cáo của từng lượt chạy và log của mọi lần gọi CLI), và một vài thứ trong thư mục dữ liệu riêng của AgentDuo. Công việc của bạn chỉ được gửi tới hai CLI; riêng lượt chạy research còn tra cứu nguồn bằng mã định danh hoặc tiêu đề."),
  sections: [
    {
      id: "runs-dir",
      title: "Thư mục runs",
      html: `${p("Mặc định đó là " + c(".agentduo/runs") + " trong workspace; dùng " + c("paths.runs_dir") + " để đổi vị trí. AgentDuo tạo thư mục này kèm một tệp " + c(".gitignore") + " chứa " + c("*") + ", nên dữ liệu trong đó không vào Git, và mọi snapshot đều loại trừ thư mục này.")}
${table({
  caption: "Thư mục runs chứa gì",
  head: ["Đường dẫn", "Là gì"],
  rows: [
    [c("<run id>/"), "một lượt chạy pipeline, ví dụ " + c("20261031-101500-add-refresh-tokens")],
    [c("conversations/<id>/"), "một cuộc trò chuyện: " + c("conversation.json") + " (có từ khi đã có tin nhắn), log và " + c("attachments/") + " của cuộc trò chuyện"],
    [c("conversations/<id>/.lock"), "do cửa sổ đang làm việc trong cuộc trò chuyện nắm giữ, trong lúc cửa sổ đó làm việc"],
    [c("conversations/<id>/archived"), "có mặt khi cuộc trò chuyện đang ở trạng thái lưu trữ (" + link("docs/conversations#archive", "lưu trữ") + ")"],
    [c("teams/<id>/"), "một lượt chạy team: " + link("docs/data-diagnostics#crew-runs", "xem bên dưới")],
    [c("research/<id>/"), "một lượt chạy research: " + link("docs/data-diagnostics#crew-runs", "xem bên dưới")],
    [c("LATEST"), "id của lượt chạy gần nhất, là lượt chạy mà " + c("duo resume") + " chọn"],
    [c(".lock"), "khóa workspace: do cửa sổ có việc đang chạy trong workspace (một câu trả lời, một cuộc thảo luận, một lượt chạy) nắm giữ, kèm process id của cửa sổ đó. " + link("docs/workspace#windows", "Nhiều cửa sổ")],
  ],
})}
${note(p("Chỉ đổi " + c("paths.runs_dir") + " khi đã đóng hết mọi AgentDuo: khóa workspace nằm trong thư mục này."), "warning")}`,
    },
    {
      id: "run-files",
      title: "Tệp của lượt chạy",
      html: `${p("Mọi thứ của một lượt chạy pipeline nằm trong " + c(".agentduo/runs/<run id>/") + ":")}
${table({
  caption: "Các tệp của một lượt chạy",
  head: ["Tệp", "Chứa gì"],
  rows: [
    [c("state.json"), "trạng thái của lượt chạy, được ghi lại sau mỗi bước; nhờ tệp này mà lượt chạy resume được, và tệp cũng ghi nơi lưu các snapshot"],
    [c("config.json"), "cấu hình lúc lượt chạy bắt đầu (" + c("duo resume --reload-config") + " sẽ thay tệp này)"],
    [c("report.md"), "dòng thời gian, chế độ và số liệu, kết quả các cổng kiểm tra, diff stat, các vấn đề chưa giải quyết, cảnh báo, mức sử dụng, ngân sách, chi phí và token"],
    [c("metrics.json"), "các con số mà " + c("duo stats") + " so sánh: chế độ, các lời gọi, token và chi phí theo từng bước, số vòng, các quyết định, số phút và kết quả cuối cùng"],
    [c("verification.json"), "căn cứ cho " + c("DONE") + ": snapshot của code cuối cùng, kết quả của từng cổng kiểm tra và bản review đã chấp thuận"],
    [c("events.jsonl"), "các sự kiện của lượt chạy, mỗi dòng một đối tượng JSON, có ghi thời điểm"],
    [c("plan.v<n>.md") + ", " + c("plan.v<n>.json") + ", " + c("plan.md"), "từng phiên bản của kế hoạch, và bản mới nhất"],
    [c("proposal.json") + ", " + c("proposal.md"), "kế hoạch riêng của verifier, ở chế độ deep"],
    [c("critique.r<n>.json") + ", " + c("plan-feedback.md"), "từng lần kiểm tra kế hoạch, và toàn bộ các lần đó dưới dạng Markdown"],
    [c("plan.final.md"), "kế hoạch cuối cùng (lượt chạy của AgentDuo 0.19 trở về trước còn có xác nhận chốt của planner, " + c("approval.r<n>.json") + ")"],
    [c("clarification.<n>.json"), "từng câu hỏi builder đặt ra khi lập kế hoạch, và câu trả lời của bạn (" + link("docs/questions", "câu hỏi") + ")"],
    [c("review.r<n>.json") + ", " + c("review.json"), "từng lần review code, và lần mới nhất"],
    [c("diff.r<n>.patch"), "toàn bộ diff được đưa cho mỗi lần review code"],
    [c("gates/"), "đầu ra của từng cổng kiểm tra, mỗi cổng và mỗi vòng một tệp " + c(".log")],
    [c("attachments/"), "bản sao các tệp đính kèm vào tác vụ"],
    [c("logs/"), "mọi lần gọi CLI, xem bên dưới"],
  ],
})}
${p("Mỗi tệp JSON từ agent đều ghi id tác vụ, vòng, thời điểm, Git SHA và phiên bản kế hoạch.")}
${h3("call-logs", "Log của từng lần gọi")}
${p("Mỗi lần gọi CLI ghi vào " + c("logs/") + " các tệp đặt tên theo bước, vòng và lần thử (" + c("<step>.a<attempt>.*") + "):")}
${ul([
  `${c(".prompt.md")}: prompt đúng như agent nhận được (ảnh đính kèm chỉ được liệt kê, không bao giờ ghi nội dung byte);`,
  `${c(".cmd.json")}: dòng lệnh;`,
  `${c(".events.jsonl")}: luồng sự kiện thô của CLI; ${c(".stderr.txt")}: đầu ra lỗi của CLI;`,
  `${c(".output.json")} hoặc ${c(".answer.md")}: câu trả lời mà AgentDuo đã đọc;`,
  `${c(".answers.jsonl")}: câu trả lời của bạn cho các yêu cầu cấp quyền của Claude; ${c(".attachments.json")}: các tệp mà lần gọi nhận được.`,
])}
${p("Bước nào thất bại vì lỗi sẽ để lại " + c("logs/error-step<n>.txt") + ". Cuộc trò chuyện cũng giữ log của các lần gọi như vậy, trong thư mục riêng của nó.")}`,
    },
    {
      id: "crew-runs",
      title: "Lượt chạy team và research",
      html: `${table({
  caption: "Nơi lượt chạy team và research lưu tệp",
  head: ["Đường dẫn", "Chứa gì"],
  rows: [
    [c("<runs>/teams/<id>/"), "một lượt chạy team: " + c("state.json") + ", cấu hình và danh tính lúc bắt đầu, và log. " + link("docs/team", "Chế độ team")],
    [c("<runs>/research/<id>/"), "một lượt chạy research: " + c("state.json") + ", cấu hình và danh tính lúc bắt đầu, log, các tệp của bạn, và dossier ở trạng thái hiện tại (" + c("dossier/") + "). " + link("docs/research", "Chế độ research")],
    [c("research/<name>/") + " trong workspace", "dossier của lượt chạy research, sau khi bạn ký (dùng tên khác nếu thư mục đó đã tồn tại); các thí nghiệm và bài báo của các giai đoạn sau cũng được ghi vào cùng thư mục này"],
  ],
})}
${p("Các thành viên của team làm việc trong worktree riêng, và team lưu các quy tắc của mình, đều trong thư mục dữ liệu của AgentDuo (xem bên dưới), không bao giờ trong workspace của bạn.")}`,
    },
    {
      id: "data-folder",
      title: "Thư mục dữ liệu của AgentDuo",
      html: `${p("Một vài thứ nằm ngoài mọi workspace, trong thư mục dữ liệu riêng của AgentDuo:")}
${table({
  caption: "Vị trí thư mục dữ liệu",
  head: ["Hệ điều hành", "Thư mục"],
  rows: [
    ["macOS, Linux", c("$XDG_DATA_HOME/agentduo") + ", nếu không thì " + c("~/.local/share/agentduo")],
    ["Windows", c("%LOCALAPPDATA%\\agentduo") + ", nếu không thì " + c("%APPDATA%\\agentduo")],
  ],
})}
${table({
  caption: "Thư mục dữ liệu chứa gì",
  head: ["Đường dẫn", "Là gì"],
  rows: [
    [c("repositories/<id>.git"), "snapshot của các lượt chạy trong thư mục không có repository Git, mỗi lượt chạy một repository (" + link("docs/workspace#internal-repository", "repository riêng của AgentDuo") + "). Các repository này vẫn còn sau khi lượt chạy kết thúc: hãy xóa repository của một lượt chạy khi bạn không còn cần lượt chạy đó."],
    [c("teams/<run id>/"), "các Git worktree của các thành viên trong một lượt chạy team"],
    [c("team-rules/<workspace>/<team>/RULES.md"), "các quy tắc của một team, được giữ từ lượt chạy này sang lượt chạy khác; AgentDuo chỉ ghi thêm vào, không bao giờ sửa hay xóa"],
    [c("codex-threads/") + ", " + c("claude-sessions/"), "tổng mức sử dụng cộng dồn của từng session được tiếp tục, để lời gọi tiếp nối chỉ tính phần nó dùng thêm"],
  ],
})}`,
    },
    {
      id: "attachments",
      title: "Tệp đính kèm",
      html: `${ul([
  `AgentDuo sao chép từng tệp đính kèm, giữ nguyên từng byte, vào ${c("conversations/<id>/attachments/")}, hoặc với tác vụ pipeline thì vào ${c("attachments/")} của lượt chạy. Nhờ vậy ${c("/resume")} không cần tệp gốc, cũng không cần cuộc trò chuyện.`,
  "Các bản sao không bao giờ nằm trong snapshot hay trong diff mà verifier xem.",
  "Tệp đang chờ gửi sẽ bị bỏ khi bạn dùng " + c("/new") + " và khi chat đóng; tệp đã gửi thì vẫn được giữ.",
])}
${p("Xem thêm: " + link("docs/attachments", "tệp đính kèm") + ".")}`,
    },
    {
      id: "doctor",
      title: "duo doctor",
      html: `${code("duo doctor", { lang: "sh", label: "Terminal" })}
${p("Kiểm tra cài đặt của bạn mà không gọi model:")}
${ul([
  "Node (22.12 trở lên) và Git: phiên bản Git (chế độ team cần 2.38 trở lên), và snapshot của pipeline sẽ nằm ở đâu, trong repository của workspace hay repository riêng của AgentDuo;",
  "các tệp cấu hình và các output schema;",
  "từng CLI: có tìm thấy không, phiên bản, và các cờ giao thức mà AgentDuo cần;",
  "các lưu ý về quyền, chẳng hạn Codex làm builder thì dựa vào sandbox Codex của bạn;",
  "lệnh của từng cổng kiểm tra, và Git có bỏ qua thư mục runs hay không.",
])}
${p("Hãy chạy lệnh này sau khi cài hoặc nâng cấp Claude Code hay Codex. Ứng dụng desktop hiện cùng các bước kiểm tra đó trong Settings → Diagnostics.")}`,
    },
    {
      id: "desktop",
      title: "Chẩn đoán trong ứng dụng desktop",
      html: `${ul([
  "<strong>Settings → Diagnostics</strong> hiện các phiên bản, PATH mà agent nhận được cùng nguồn gốc của từng mục trong đó, trạng thái của cả hai CLI, các bước kiểm tra của " + c("duo doctor") + " và các dòng log gần đây của ứng dụng, kể cả log của trình cập nhật.",
  "<strong>Export</strong> ghi ra đúng những gì phần xem trước hiển thị. Bản xuất không chứa thông tin đăng nhập, prompt, tệp đính kèm hay biến môi trường; thư mục home được ghi thành " + c("~") + ", và các token dài được thay bằng " + c("[redacted]") + ".",
  "<strong>Settings → Data & storage</strong> (chỉ đọc) cho biết lượt chạy và cuộc trò chuyện được lưu ở đâu, và ứng dụng giữ dữ liệu riêng ở đâu.",
])}
${table({
  caption: "Dữ liệu riêng của ứng dụng desktop (tùy chọn, danh sách dự án, bản nháp, log)",
  head: ["Hệ điều hành", "Thư mục"],
  rows: [
    ["macOS", c("~/Library/Application Support/AgentDuo")],
    ["Windows", c("%APPDATA%\\AgentDuo")],
    ["Linux", c("~/.config/AgentDuo")],
  ],
})}`,
    },
  ],
  related: ["docs/pipeline", "docs/decisions-resume", "docs/workspace", "docs/attachments", "docs/permissions"],
});
