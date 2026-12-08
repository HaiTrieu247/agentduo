export default ({ c, kbd, link, code, p, ul, table, note, h3 }) => ({
  title: "Lệnh gạch chéo",
  description: "Mọi lệnh mà chat AgentDuo nhận: /claude, /codex, /pipeline, /discuss, /team, /research, /resume, /attach, /usage, /mode và /settings, cùng các từ, cờ và phím tắt của chúng.",
  lead: p("Dòng bắt đầu bằng " + c("/") + " là một lệnh; mọi dòng khác là tin nhắn cho agent được ghi bên dưới ô nhập, ghi chú cho pipeline đang chạy, hoặc tin nhắn cho PM của team hay advisor của lượt chạy research đang chạy. Chat trong terminal, ứng dụng desktop và VS Code đọc lệnh theo cùng một cách."),
  sections: [
    {
      id: "typing",
      title: "Tin nhắn và lệnh",
      html: `${ul([
  "Tin nhắn thường được gửi tới người nhận hiện tại: Codex khi cuộc trò chuyện bắt đầu, cho đến khi " + c("/claude") + " hoặc " + c("/codex") + " đổi người nhận.",
  "Khi pipeline đang chạy, tin nhắn thường là một ghi chú cho nó: các agent nhận được từ bước tiếp theo. Xem " + link("docs/conversations#notes", "Ghi chú") + ".",
  "Khi một lượt chạy team hay research đang diễn ra trong cuộc trò chuyện, tin nhắn thường được gửi tới PM hay advisor của nó, cùng các file đang chờ.",
  "Gõ " + c("/") + " sẽ hiện danh sách lệnh, và các từ mỗi lệnh nhận khi bạn gõ tiếp.",
  "Lệnh mà chat không biết sẽ không được gửi đi đâu: chat trả lời " + c("unknown command … — /help lists the commands") + ".",
])}`,
    },
    {
      id: "agents",
      title: "Hỏi một agent",
      html: `${table({
  caption: "Các lệnh hỏi một agent",
  head: ["Lệnh", "Tác dụng"],
  rows: [
    [c("/claude <question>"), "Hỏi Claude Code, bất kể người nhận hiện tại là ai."],
    [c("/codex <question>"), "Hỏi Codex, bất kể người nhận hiện tại là ai."],
    [c("/claude") + ", " + c("/codex"), "Gõ riêng: các tin nhắn tiếp theo của bạn sẽ gửi tới agent đó."],
    [c("/claude -- <question>"), "Luôn là câu hỏi, kể cả khi nó bắt đầu bằng tên một thiết lập (" + c("/claude -- model of the cache?") + ")."],
  ],
})}
${p("Các từ sau " + c("/claude") + " hoặc " + c("/codex") + " chỉ là thiết lập khi chúng có đúng dạng của một thiết lập (" + link("docs/slash-commands#settings", "bên dưới") + "); mọi thứ khác là câu hỏi. Khi các từ bắt đầu giống một thiết lập nhưng không khớp, chúng được gửi đi như câu hỏi và chat cho biết cách đặt thiết lập đó.")}`,
    },
    {
      id: "work",
      title: "Giao việc cho cả hai agent",
      html: `${table({
  caption: "Các lệnh bắt đầu công việc",
  head: ["Lệnh", "Tác dụng"],
  rows: [
    [c("/pipeline [--mode auto|fast|balanced|deep] <task>"), "Chạy toàn bộ quy trình: builder lập kế hoạch và triển khai, các gate chạy, verifier kiểm tra kế hoạch và review code đến mức chế độ yêu cầu. " + c("--mode") + ", đặt ở đầu, chọn chế độ cho lượt chạy này thay cho " + c("pipeline.mode") + ". Cần cài " + c("git") + ", nhưng không cần repository: ở thư mục không có repository, AgentDuo giữ các snapshot của lượt chạy trong một repository riêng của nó (" + link("docs/workspace", "Workspace và cửa sổ") + "). " + link("docs/pipeline", "Pipeline") + "."],
    [c("/discuss <question>"), "Người nhận trả lời, agent kia review, hai bên sửa cho đến khi đồng ý, rồi Codex tổng kết. Chạy được trong mọi thư mục, không cần git. " + link("docs/discuss", "Thảo luận") + "."],
    [c("/team <request>"), "Giao yêu cầu cho một team (PM, techlead, dev, tester): bạn chỉ nói chuyện với PM của nó. Kiểm tra " + c("git") + " như " + c("/pipeline") + ". Xem " + link("docs/slash-commands#team", "/team") + " bên dưới."],
    [c("/research <question>"), "Giao một câu hỏi nghiên cứu cho một team research (advisor, PI, scout, critic, engineer): bạn chỉ nói chuyện với advisor của nó. Xem " + link("docs/slash-commands#research", "/research") + " bên dưới."],
  ],
})}
${p("Không kèm từ nào, mỗi lệnh in ra cách dùng. Các file đang chờ gửi sẽ đi cùng nhiệm vụ, câu hỏi hoặc yêu cầu.")}`,
    },
    {
      id: "runs",
      title: "Lượt chạy",
      html: `${table({
  caption: "Các lệnh về lượt chạy hiện tại",
  head: ["Lệnh", "Tác dụng"],
  rows: [
    [c("/resume"), "Tiếp tục lượt chạy của cuộc trò chuyện này: lượt đã dừng bằng " + kbd("Esc") + ", nếu không thì lượt gần nhất của cuộc trò chuyện này chưa kết thúc (" + c("DONE") + " hoặc " + c("ABORTED") + "). Một lượt chạy pipeline, team hay research; không bao giờ là lượt của cuộc trò chuyện khác."],
    [c("/resume <note>"), "Như trên, kèm lời nhắn: một ghi chú cho các agent của pipeline (và các file đang chờ), hoặc một tin nhắn cho PM của team hay advisor của lượt chạy research."],
    [c("/resume <run id>"), "Tiếp tục lượt chạy đó của workspace này, kể cả lượt do một cuộc trò chuyện khác bắt đầu."],
    [c("/plan"), "Hiển thị plan cuối của lượt chạy hiện tại (hoặc plan mới nhất)."],
    [c("/diff"), "Hiển thị diff stat của những gì lượt chạy hiện tại đã thay đổi."],
    [c("/status"), "Hiển thị pha, số vòng lập plan và triển khai, chi phí và token của lượt chạy; cả ai đang trả lời hay thảo luận lúc này."],
  ],
})}
${p("Lượt chạy hiện tại của " + c("/plan") + ", " + c("/diff") + " và " + c("/status") + " là lượt pipeline đang chạy, nếu không thì lượt đã dừng, nếu không nữa thì lượt cuối của chat này; " + c("/team status") + " và " + c("/research status") + " cho xem các lượt còn lại. Lượt chạy được tiếp tục giữ các snapshot ở nơi nó bắt đầu, trong repository của thư mục hoặc trong repository riêng của AgentDuo. Khi lượt chạy team hay research dừng vì chạm ngân sách, " + c("/resume") + " cho mỗi giới hạn đã chạm thêm một phần nữa. " + c("/resume") + " làm gì với từng kiểu dừng: " + link("docs/decisions-resume", "Quyết định và tiếp tục") + ".")}`,
    },
    {
      id: "team",
      title: "Team: /team",
      html: `${table({
  caption: "Các lệnh của team",
  head: ["Lệnh", "Tác dụng"],
  rows: [
    [c("/team <request>"), "Bắt đầu một lượt chạy team với yêu cầu đó, cùng các file đang chờ. Các tin nhắn tiếp theo của bạn đến PM của nó, người duy nhất nói chuyện với bạn."],
    [c("/team status"), "Lượt chạy team đang chạy (nếu không thì lượt gần nhất của workspace) đang ở đâu: pha, nó chờ gì, mức dùng, và từng task cùng người đang nhận nó."],
    [c("/team members"), "Team: các thành viên của lượt đang chạy, nếu không thì team mà cấu hình đưa ra (" + link("docs/config-reference#team", "team") + ")."],
    [c("/team abort"), "Kết thúc lượt chạy team của cuộc trò chuyện này, dù đang chạy hay đã dừng."],
    [c("/team undo [run]"), "Đưa ra khỏi thư mục kết quả mà lượt chạy team gần nhất đã ghi vào đó, hoặc kết quả của lượt được nêu tên. Bị từ chối khi thư mục đã thay đổi từ đó, để không mất gì của bạn."],
  ],
})}
${p(c("status") + ", " + c("members") + " và " + c("abort") + " chỉ được tính khi là từ duy nhất sau " + c("/team") + ", còn " + c("undo") + " thì kèm tối đa một id lượt chạy; mọi từ khác là một yêu cầu. " + kbd("Esc") + " dừng team và " + c("/resume") + " tiếp tục. Xem thêm ở " + link("docs/team", "Chế độ team") + ".")}`,
    },
    {
      id: "research",
      title: "Research: /research",
      html: `${table({
  caption: "Các lệnh của research",
  head: ["Lệnh", "Tác dụng"],
  rows: [
    [c("/research <question>"), "Bắt đầu một lượt chạy research với câu hỏi đó, cùng các file đang chờ. Các tin nhắn tiếp theo của bạn đến advisor của nó, người duy nhất nói chuyện với bạn."],
    [c("/research status"), "Lượt chạy research đang ở đâu: lượt đang chạy, nếu không thì lượt đã dừng của cuộc trò chuyện này, nếu không nữa thì lượt gần nhất của workspace."],
    [c("/research abort"), "Kết thúc lượt chạy research của cuộc trò chuyện này, dù đang chạy hay đã dừng; các lượt chạy thí nghiệm của nó còn chạy trên máy này cũng bị dừng."],
    [c("/research continue [run]"), "Lượt chạy research gần nhất của cuộc trò chuyện này, hoặc lượt được nêu tên, đi tiếp: các plan bị tranh chấp được hỏi lại, và lượt chạy đã dừng ở cổng giữa hai pha sẽ hỏi lại cổng đó (thí nghiệm sau dossier, bài báo sau thí nghiệm, một bài báo mới sau bài đã viết). " + link("docs/research-experiments", "Thí nghiệm") + ", " + link("docs/research-paper", "Bài báo") + "."],
    [c("/research autopilot on|off"), "Giao các quyết định của lượt chạy cho autopilot, hoặc trả lại cho bạn: của lượt research đang chạy, hoặc lượt đã dừng của cuộc trò chuyện này, khi đó nó đi tiếp dưới sự điều khiển của autopilot. " + link("docs/research-autopilot", "Autopilot của research") + "."],
    [c("/research undo [run]"), "Đưa ra khỏi thư mục dossier mà lượt chạy research gần nhất đã ghi vào đó, hoặc dossier của lượt được nêu tên."],
  ],
})}
${p(c("status") + " và " + c("abort") + " chỉ được tính khi là từ duy nhất sau " + c("/research") + ", " + c("undo") + " và " + c("continue") + " kèm tối đa một id lượt chạy, còn " + c("autopilot") + " kèm " + c("on") + " hoặc " + c("off") + "; mọi từ khác là một câu hỏi. " + kbd("Esc") + " dừng lượt chạy và " + c("/resume") + " tiếp tục. Xem thêm ở " + link("docs/research", "Chế độ research") + ".")}`,
    },
    {
      id: "files",
      title: "File",
      html: `${table({
  caption: "Các lệnh cho file đính kèm",
  head: ["Lệnh", "Tác dụng"],
  rows: [
    [c("/attach <path>"), "Đính kèm bản sao của một file (ảnh, PDF, văn bản, mã nguồn…) vào tin nhắn tiếp theo. Mỗi lần một file; đường dẫn có dấu cách thì đặt trong ngoặc kép hoặc escape. " + c("~/") + " là thư mục home của bạn."],
    [c("/attachments"), "Liệt kê các file đang chờ gửi cùng tin nhắn tiếp theo, có đánh số."],
    [c("/detach <n>") + ", " + c("/detach all"), "Bỏ một file đang chờ (theo số thứ tự) hoặc bỏ tất cả."],
  ],
})}
${code('/attach screenshots/bug.png\n/attach "~/Desktop/My notes.pdf"\n/detach 1', { label: "Chat" })}
${p("Xem thêm ở " + link("docs/attachments", "File đính kèm") + ".")}`,
    },
    {
      id: "settings",
      title: "Thiết lập: /mode, /claude, /codex và /settings",
      html: `${p("Các lệnh này phỏng theo " + c("/model") + ", " + c("/effort") + ", " + c("/permissions") + " và " + c("/add-dir") + " của chính các CLI, và chỉ thay đổi các cờ mà AgentDuo truyền vào. Không kèm giá trị, mỗi lệnh hiển thị thiết lập hiện tại.")}
${table({
  caption: "Các lệnh thiết lập",
  head: ["Lệnh", "Tác dụng"],
  rows: [
    [c("/mode manual|acceptEdits|auto"), "Chế độ quyền của Claude, trong chat và ở bước implement của pipeline: Manual (hỏi trước mỗi lần sửa), Edit automatically, hoặc Auto. " + kbd("Shift") + "+" + kbd("Tab") + " chuyển vòng qua các chế độ."],
    [c("/claude model <name|default>"), "Model hoặc bí danh của Claude (" + c("opus") + ", " + c("sonnet") + ", " + c("haiku") + ", hoặc tên đầy đủ)."],
    [c("/claude effort low|medium|high|xhigh|max|default"), "Mức effort của Claude."],
    [c("/claude permissions allow|deny <rule>"), "Một quy tắc công cụ cho các lệnh gọi của AgentDuo, bổ sung vào thiết lập riêng của Claude Code, ví dụ " + c("Bash(npm test:*)") + "."],
    [c("/claude permissions remove <rule>"), "Bỏ một quy tắc allow hoặc deny. Gõ riêng " + c("/claude permissions") + " để liệt kê các quy tắc."],
    [c("/claude add-dir <path>"), "Thêm một thư mục mà Claude được làm việc."],
    [c("/codex model <name|default> [effort]"), "Model của Codex, kèm mức reasoning effort nếu muốn: " + c("minimal") + ", " + c("low") + ", " + c("medium") + ", " + c("high") + ", " + c("xhigh") + ", " + c("max") + "."],
    [c("/codex permissions read-only|auto|full-access|default"), "Những gì Codex được làm: chỉ đọc, sửa file trong workspace, hoặc sửa mọi file và dùng mạng. " + c("full-access") + " cần thêm " + c("--yes") + "."],
    [c("/settings claude|codex <setting> …"), "Dạng chuẩn của cùng các thiết lập: gõ sai sẽ nhận được cách dùng thay vì trở thành câu hỏi. " + c("/settings mode …") + " tương đương " + c("/mode") + "."],
    [c("/settings") + ", " + c("/config"), "Hiển thị các thiết lập mà cả hai agent đang dùng, cùng model của chúng."],
  ],
})}
${h3("scope", "Chat này, workspace này, hay mọi workspace")}
${table({
  caption: "Nơi lưu một thiết lập",
  head: ["Cờ", "Lưu ở"],
  rows: [
    ["(không có)", "Chỉ trong chat này, đến khi nó kết thúc."],
    [c("--save"), "Ghi thêm vào " + c(".agentduo/config.yaml") + " của workspace."],
    [c("--global"), "Ghi thêm vào cấu hình người dùng (" + c("~/.config/agentduo/config.yaml") + ", hoặc " + c("%APPDATA%\\agentduo\\config.yaml") + " trên Windows), cho mọi workspace. Nếu cấu hình của workspace đặt cùng khóa đó, chat sẽ báo rằng cấu hình workspace thắng ở đó."],
    [c("--yes"), "Xác nhận " + c("/codex permissions full-access") + "."],
  ],
})}
${code("/claude model opus --save\n/codex permissions auto --global\n/mode acceptEdits\n/claude permissions allow Bash(npm test:*)", { label: "Chat" })}
${h3("reset", "Quay về mặc định")}
${p(c("default") + " ở vị trí model, effort hay quyền của Codex để CLI tự quyết theo cấu hình riêng của nó: AgentDuo không truyền cờ nào. " + c("/mode manual") + " là chế độ mặc định của Claude, và " + c("/claude permissions remove <rule>") + " bỏ một quy tắc.")}
${h3("when", "Khi nào thay đổi có hiệu lực")}
${p("Thay đổi từ các lệnh này áp dụng cho lượt chạy hoặc cuộc thảo luận đang diễn ra từ lần gọi agent kế tiếp, và vào cấu hình đã lưu của nó, nên lần tiếp tục sau vẫn giữ. Câu hỏi nhận thay đổi từ câu hỏi kế tiếp.")}
${note(p("Các thiết lập chỉ áp dụng cho công việc mới (ai làm builder và ai làm verifier trong " + c("agents") + ", chế độ và số vòng của " + c("pipeline") + ", mọi khóa " + c("limits") + ", các khóa của team và research) không phải là lệnh chat; chúng nằm trong các file cấu hình và Settings của ứng dụng desktop: " + link("docs/config-reference", "Tham chiếu cấu hình") + "."))}`,
    },
    {
      id: "session",
      title: "Bản thân chat",
      html: `${table({
  caption: "Các lệnh về chat",
  head: ["Lệnh", "Tác dụng"],
  rows: [
    [c("/usage"), "Claude Code và Codex đã dùng bao nhiêu hạn mức của gói, không gọi model nào. " + link("docs/accounts-usage", "Tài khoản và mức dùng") + "."],
    [c("/new"), "Một cuộc trò chuyện mới: các agent không còn thấy những gì đã nói trước đó. Lượt chạy đã dừng vẫn tiếp tục được. Trong VS Code, nó mở trong một tab riêng."],
    [c("/help"), "Liệt kê các lệnh, thiết lập và phím tắt."],
    [c("/quit") + ", " + c("/exit"), "Thoát; pipeline đang chạy dừng ở bước hiện tại và vẫn tiếp tục được."],
  ],
})}
${p("Mở, lưu trữ (archive) và xóa một cuộc trò chuyện đã lưu không phải là lệnh chat: hãy dùng danh sách cuộc trò chuyện của ứng dụng desktop hoặc VS Code, hoặc " + c("duo chat") + " trong terminal (" + link("docs/cli#conversations", "duo chat") + "; " + link("docs/conversations", "Cuộc trò chuyện") + ").")}`,
    },
    {
      id: "keys",
      title: "Phím tắt",
      html: `${table({
  caption: "Phím trong chat",
  head: ["Phím", "Tác dụng"],
  rows: [
    [kbd("Enter"), "Gửi dòng đã gõ. Nếu có file đang chờ mà không có chữ, các file được gửi riêng."],
    [kbd("Esc"), "Dừng việc đang chạy: câu trả lời hay cuộc thảo luận kết thúc tại đó; bước hiện tại của pipeline dừng lại, hoặc lượt chạy team hay research dừng lại, và " + c("/resume") + " sẽ tiếp tục nó."],
    [kbd("Shift") + "+" + kbd("Tab"), "Đổi chế độ của Claude: Manual, Edit automatically, Auto (như trong Claude Code)."],
    [kbd("Ctrl") + "+" + kbd("C") + " hai lần", "Thoát chat trong terminal."],
  ],
})}
${p("Trong ứng dụng desktop và VS Code, menu người nhận còn có " + c("Discuss") + ", " + c("Pipeline") + ", " + c("Team") + " và " + c("Research") + ": khi đó nội dung bạn gửi là câu hỏi, nhiệm vụ hoặc yêu cầu. Lệnh gõ tay vẫn được xử lý đúng như đã gõ.")}`,
    },
  ],
  related: ["docs/conversations", "docs/cli", "docs/permissions", "docs/config-reference"],
});
