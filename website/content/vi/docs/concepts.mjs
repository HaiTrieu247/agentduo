import { flowFigure } from "../../../lib/figures.mjs";
import { FLOW } from "../pages/home.mjs";

export default ({ c, link, p, ul, table, h3 }) => ({
  title: "AgentDuo hoạt động thế nào",
  description: "Các ý tưởng đằng sau AgentDuo: hai agent chạy như CLI, builder và verifier, workspace, cuộc trò chuyện và lượt chạy, snapshot, câu hỏi từ agent, chế độ team và research, và vì sao nó không cưỡng chế gì.",
  lead: p("AgentDuo là một bộ chuyển tiếp. Nó khởi động Codex và Claude Code thành các tiến trình trong workspace của bạn, đưa cho mỗi bên prompt đúng với vai trò, kiểm tra kết quả trả về rồi chuyển tiếp. Dưới đây là các thành phần nó làm việc cùng."),
  sections: [
    {
      id: "agents",
      title: "Hai agent, chạy như CLI",
      html: `${p("Mỗi agent là CLI bạn đã cài: " + c("codex") + " (chạy bằng " + c("codex exec") + ") và " + c("claude") + " (chạy bằng " + c("claude -p") + "). AgentDuo không tự gọi API của model, không giữ thông tin xác thực và không thêm gì vào công cụ của các agent.")}
${p("Với mỗi lần gọi, AgentDuo chỉ truyền các cờ mà giao thức cần: sự kiện JSON dạng stream, schema đầu ra của bước (" + c("--output-schema") + " cho Codex, " + c("--json-schema") + " cho Claude) và prompt qua đầu vào chuẩn. " + c("args") + " và " + c("role_args") + " bạn đã cấu hình cũng được đi kèm. Mọi thứ còn lại (model mặc định, quyền, sandbox, máy chủ MCP) là cấu hình riêng của từng CLI.")}`,
    },
    {
      id: "roles",
      title: "Builder và verifier",
      html: `${table({
        caption: "Hai bên của một lượt chạy pipeline",
        head: ["Bên", "Khóa cấu hình", "Mặc định", "Các bước", "Trả lời bằng"],
        rows: [
          ["Builder", c("agents.builder"), "Claude Code", "lập kế hoạch (" + c("planner") + ") và triển khai (" + c("implementer") + "), trong cùng một session", "một kế hoạch; một báo cáo triển khai: hoàn thành hoặc bị chặn"],
          ["Verifier", c("agents.verifier"), "Codex", "kiểm tra kế hoạch (" + c("plan_reviewer") + ", và cả kế hoạch riêng của nó ở chế độ deep) và review code (" + c("code_reviewer") + "), trong session riêng của nó", "một lượt kiểm tra kế hoạch hoặc một bản review: chấp thuận, hoặc các vấn đề và phát hiện theo mức độ"],
        ],
      })}
${p("Một lượt chạy làm bao nhiêu phần trong số đó tùy vào " + link("docs/pipeline#modes", "chế độ") + " của nó: một tác vụ nhỏ mà các cổng kiểm chứng được có thể không cần kiểm tra kế hoạch hay review, một tác vụ lớn hoặc rủi ro thì có cả hai, cùng một kế hoạch riêng của verifier. Nếu vòng sửa giậm chân tại chỗ, builder và verifier đổi vai một lần.")}
${p("Mỗi câu trả lời là JSON phải khớp một schema nghiêm ngặt (thư mục " + c("packages/engine/schemas/") + " của repository). Câu trả lời không khớp được sửa ngay trong cùng session, agent chỉ được báo những gì cần sửa, tối đa thêm " + c("limits.max_retries") + " lần (mặc định là 1). Lần gọi quá thời gian hoặc im lặng quá lâu tiếp tục trong cùng session, còn giới hạn sử dụng thì không bao giờ được thử lại: lượt chạy dừng và hỏi bạn.")}`,
    },
    {
      id: "workspace",
      title: "Workspace",
      html: `${p("Workspace là thư mục AgentDuo chạy trong đó: thư mục bạn khởi động " + c("duo") + " (hoặc " + c("--dir") + "), dự án bạn mở trong ứng dụng desktop, hoặc thư mục VS Code. Khi không có thư mục nào, ứng dụng desktop và tiện ích dùng thư mục home của bạn.")}
${ul([
  "Cả hai agent đều chạy ở đó.",
  `${c(".agentduo/")} nằm ở đó: cấu hình dự án và, theo mặc định, thư mục runs.`,
  "Chỉ những thay đổi bên trong workspace mới được gửi cho verifier. Thay đổi ở nơi khác trong cùng repository sẽ tạo cảnh báo, kèm đường dẫn tương đối so với workspace.",
])}
${p("Terminal, VS Code và ứng dụng desktop có thể cùng mở trên một workspace. Mỗi nơi chỉ giữ workspace trong lúc công việc của nó đang chạy, nên chúng lần lượt làm việc: tin nhắn gửi trong lúc cửa sổ khác đang làm sẽ quay lại ô soạn tin của bạn. " + link("docs/workspace", "Workspace và cửa sổ") + ".")}`,
    },
    {
      id: "conversation-and-run",
      title: "Cuộc trò chuyện và lượt chạy pipeline",
      html: `${p("Có hai loại công việc, và chúng được tách biệt:")}
${table({
  caption: "So sánh cuộc trò chuyện và lượt chạy",
  head: ["", "Cuộc trò chuyện", "Lượt chạy pipeline"],
  rows: [
    ["Bắt đầu bằng", "một tin nhắn, một câu hỏi cho agent, " + c("/discuss"), c("/pipeline <task>") + " hoặc " + c('duo "<task>"')],
    ["Câu trả lời", "văn bản thuần, hiển thị đầy đủ", "JSON theo từng bước, đã được kiểm tra"],
    ["Cần Git", "không", "cần cài Git để chụp snapshot và diff workspace; không cần repository"],
    ["Lưu tại", c("<runs>/conversations/<id>/"), c("<runs>/<run-id>/")],
    ["Dừng bằng Esc", "câu trả lời kết thúc; không giữ lại gì", "bước kết thúc; lượt chạy có thể được resume"],
  ],
})}
${p("Lượt chạy pipeline bắt đầu từ một cuộc trò chuyện sẽ được cho biết những gì đã nói trước tác vụ, và các tác vụ pipeline trước đó của cuộc trò chuyện đã làm gì. " + link("docs/conversations", "Cuộc trò chuyện") + " và " + link("docs/pipeline", "Pipeline") + " đi sâu vào từng loại.")}
${h3("run-conversation", "Lượt chạy thuộc về cuộc trò chuyện của nó")}
${p("Một lượt chạy pipeline, cũng như một lượt chạy team, thuộc về cuộc trò chuyện đã bắt đầu nó. " + c("/resume") + " trong cuộc trò chuyện đó sẽ tiếp tục nó, và không bao giờ tiếp tục lượt chạy của cuộc trò chuyện khác: lượt chạy kia tiếp tục trong cuộc trò chuyện của chính nó, hoặc ở bất kỳ đâu bằng " + c("/resume <run id>") + ". <em>Resumable runs</em> của ứng dụng desktop mở đúng cuộc trò chuyện của lượt chạy và resume nó ở đó. Từ shell, " + c("duo resume") + " tiếp tục lượt chạy mới nhất của workspace, hoặc lượt chạy bạn nêu tên.")}`,
    },
    {
      id: "flow",
      title: "Pipeline trong một cái nhìn",
      html: `${flowFigure(FLOW, "concepts-flow")}
${p("Một lượt chạy đến " + c("DONE") + " khi mọi cổng bắt buộc đều qua, không còn phát hiện chặn nào, và verifier chấp thuận (hoặc, ở lượt chạy fast không cần review, các cổng chấp thuận). Khi chạm giới hạn, một agent thất bại hoặc bị chặn, hoặc xuất hiện phát hiện nghiêm trọng, nó dừng ở " + c("HUMAN_REVIEW") + " và hỏi bạn. " + link("docs/decisions-resume", "Quyết định, dừng và resume") + ".")}`,
    },
    {
      id: "snapshots",
      title: "Snapshot và diff",
      html: `${p("Trước vòng triển khai đầu tiên, AgentDuo ghi lại trạng thái workspace thành một snapshot Git, và ghi thêm một snapshot sau mỗi vòng. Snapshot là các commit object lưu dưới " + c("refs/agentduo/<run-id>/") + "; chúng dùng một index tạm, nên nhánh, index và các thay đổi đã stage của bạn không bị đụng tới. Verifier nhận diff giữa mốc gốc và snapshot mới nhất, tối đa " + c("limits.max_diff_chars") + " ký tự. Thay đổi bạn làm trước lượt chạy thuộc về mốc gốc, nên không nằm trong diff.")}
${p("Dữ liệu lượt chạy, tệp đính kèm và " + c(".claude/settings.local.json") + " bị loại khỏi mọi snapshot. Không bao giờ có gì được commit vào nhánh của bạn hay được push.")}
${h3("no-repository", "Trong thư mục không có repository")}
${p("Thư mục không có repository Git không cần " + c("git init") + ". Lượt chạy giữ snapshot trong một bare repository riêng của AgentDuo, tạo cho lượt chạy đó dưới thư mục dữ liệu của nó: " + c("~/.local/share/agentduo/repositories/") + " (hoặc " + c("$XDG_DATA_HOME/agentduo/repositories/") + ") trên macOS và Linux, " + c("%LOCALAPPDATA%\\agentduo\\repositories\\") + " trên Windows. Không có gì được tạo trong thư mục của bạn. Snapshot lấy mọi tệp như " + c("git add") + " sẽ lấy, theo các tệp " + c(".gitignore") + " của bạn; tệp của một repository lồng bên trong được tính như tệp thường. Lượt chạy ghi lại repository đó và đọc nó ở mỗi lần resume, kể cả sau khi thư mục được " + c("git init") + ".")}
${p("Pipeline không chạy ngay trong thư mục home, trong thư mục chứa thư mục dữ liệu của AgentDuo, hay khi chưa cài " + c("git") + ". " + link("docs/workspace", "Workspace và cửa sổ") + " có chi tiết.")}`,
    },
    {
      id: "questions",
      title: "Câu hỏi từ agent",
      html: `${p("Khi có điều chỉ bạn biết mà sẽ làm thay đổi phạm vi hay kết quả, agent hỏi bạn trước khi làm tiếp. Nó tìm trong repository trước và chỉ hỏi những gì repository không trả lời được.")}
${ul([
  "Claude hỏi ngay trong bất kỳ lượt nào bằng công cụ hỏi của chính nó. Bạn nhận được một biểu mẫu: mỗi câu hỏi kèm các lựa chọn và mô tả của chúng, chọn một hay nhiều, và một ô cho lời của chính bạn.",
  "Builder có thể kết thúc một lượt lập kế hoạch bằng các câu hỏi thay vì kế hoạch. AgentDuo hỏi bạn, rồi chạy lại bước lập kế hoạch với câu trả lời của bạn.",
  "Codex không hỏi được giữa chừng một lượt: trong chat nó hỏi bằng văn bản thường, và bạn trả lời trong tin nhắn tiếp theo.",
])}
${p("Câu trả lời là thông tin. Nó không bao giờ mở rộng tác vụ, bỏ qua một cổng hay một bản review, hay nâng một giới hạn. Khi không ai trả lời được (trong CI), lượt chạy pipeline dừng với " + c("clarification_required") + ", và " + c("duo resume --answers <file>") + " trả lời nó. " + c("clarification.enabled") + " tắt các câu hỏi. " + link("docs/questions", "Câu hỏi từ agent") + ".")}`,
    },
    {
      id: "team",
      title: "Chế độ team",
      html: `${p(c("/team <request>") + " (hoặc " + c('duo team "<request>"') + ") giao một yêu cầu cho một team agent. Nó chạy bên cạnh pipeline và không thay đổi gì trong pipeline.")}
${ul([
  "<strong>Bạn chỉ nói chuyện với PM.</strong> PM hỏi cho đến khi mục tiêu, phạm vi và tiêu chí chấp nhận của bạn rõ ràng, rồi viết một bản brief để bạn duyệt. Mọi lúc cần chờ bạn (câu hỏi của nó, bản brief, kế hoạch, kết quả) đều đến với bạn thành một yêu cầu trong chat. Các thành viên không bao giờ hỏi bạn: câu hỏi của họ được chuyển đến techlead.",
  "<strong>Một techlead lập kế hoạch</strong> công việc thành các task, mỗi task có người làm, tester, các tệp nó chạm tới và các tiêu chí nó phục vụ.",
  "<strong>Thành viên làm việc trong worktree.</strong> Mỗi người làm trong một Git worktree riêng dưới thư mục dữ liệu của AgentDuo. AgentDuo gộp công việc của họ, và chỉ ghi vào thư mục của bạn khi bạn chấp nhận kết quả: các tệp đã đổi, không commit gì, kèm một bản sao lưu mà " + c("/team undo") + " khôi phục.",
  "<strong>Team học hỏi.</strong> Nó giữ một " + c("RULES.md") + " bên ngoài mọi lượt chạy: PM thêm một quy tắc sau mỗi sự cố mà team đã giải quyết, và mọi thành viên làm việc theo đó.",
])}
${p("Các lượt chạy team nằm trong " + c("<runs>/teams/<id>/") + " và cần Git 2.38 trở lên. " + link("docs/team", "Chế độ team") + ".")}`,
    },
    {
      id: "research",
      title: "Chế độ research",
      html: `${p(c("/research <question>") + " (hoặc " + c('duo research "<question>"') + ") giao một câu hỏi nghiên cứu cho một team research. Nó cũng chạy bên cạnh pipeline.")}
${ul([
  "<strong>Bạn chỉ nói chuyện với advisor.</strong> Advisor thống nhất với bạn một bản brief: câu hỏi, phạm vi, điều gì được tính là bằng chứng và các phép so sánh mà câu trả lời cần.",
  "<strong>Sổ (ledger).</strong> Các scout khảo sát tài liệu bằng tìm kiếm. AgentDuo tự tra cứu từng nguồn (arXiv, Crossref, doi.org) và ghi nguồn cùng các nhận định vào hai sổ, với các id như " + c("S12") + " và " + c("C31") + ". Một critic trên CLI còn lại kiểm tra từng nhận định.",
  "<strong>Hồ sơ (dossier).</strong> Các ý tưởng được đề xuất, xếp hạng và do bạn chọn, rồi được lập kế hoạch và đóng băng. Giai đoạn 1 kết thúc bằng một hồ sơ do bạn ký, được ghi vào " + c("research/<slug>/") + " trong thư mục của bạn, cùng một " + c("REPORT.md") + " về toàn bộ lượt chạy.",
  "<strong>Các giai đoạn sau cổng.</strong> Thí nghiệm (giai đoạn 2) và bài báo (giai đoạn 3) chỉ bắt đầu khi bạn trả lời <em>Next phase</em>. Một autopilot tùy chọn có thể điều khiển chúng, kể cả trên máy chủ qua SSH.",
])}
${p("Các lượt chạy research nằm trong " + c("<runs>/research/<id>/") + " và không cần repository Git. " + link("docs/research", "Chế độ research") + ", " + link("docs/research-experiments", "Thí nghiệm") + ", " + link("docs/research-paper", "Bài báo và review") + " và " + link("docs/research-autopilot", "Autopilot của research") + ".")}`,
    },
    {
      id: "no-rules",
      title: "AgentDuo không cưỡng chế gì",
      html: `${p("AgentDuo không có hệ thống quyền riêng và không chặn gì. Agent được làm gì do cài đặt của CLI quyết định; nên làm gì do prompt của bạn và " + c("AGENTS.md") + " hoặc " + c("CLAUDE.md") + " của repository.")}
${p("Việc AgentDuo làm là báo cáo. Tệp bị thay đổi trong lúc một agent lập kế hoạch, kiểm tra kế hoạch hoặc review, và tệp thay đổi ngoài workspace, tạo ra một " + c("warning") + " trên màn hình và trong báo cáo của lượt chạy; các lệnh gọi công cụ mà Claude bị từ chối cũng được liệt kê. " + link("docs/permissions", "Quyền") + ".")}`,
    },
  ],
  related: ["docs/pipeline", "docs/conversations", "docs/questions", "docs/workspace", "docs/team", "docs/research", "docs/permissions"],
});
