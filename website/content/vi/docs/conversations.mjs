export default ({ c, kbd, link, code, p, ul, table, note, h3 }) => ({
  title: "Cuộc trò chuyện",
  description: "Chat ba bên giữa bạn, Claude Code và Codex: ai trả lời, model, gắn tệp bằng @, ghi chú gửi giữa lượt chạy, lịch sử, lưu trữ và xóa, và chat không gắn với dự án nào.",
  lead: p("Cuộc trò chuyện là chat giữa bạn và cả hai agent. Mỗi tin nhắn gửi tới một agent, cả hai agent đều thấy những gì đã nói, và pipeline đầy đủ chỉ chạy khi bạn yêu cầu."),
  sections: [
    {
      id: "recipient",
      title: "Ai trả lời",
      html: `${p("Tin nhắn thường được gửi tới agent có tên ghi dưới ô nhập. Trong cuộc trò chuyện mới, đó là Codex; sau đó là agent bạn chọn gần nhất.")}
${table({
  caption: "Chọn người nhận",
  head: ["Bạn gõ hoặc chọn", "Kết quả"],
  rows: [
    [c("/claude <question>"), "Hỏi Claude Code câu này, chỉ lần này."],
    [c("/codex <question>"), "Hỏi Codex câu này, chỉ lần này."],
    [c("/claude") + " hoặc " + c("/codex") + ", không kèm gì", "Các tin nhắn sau đó của bạn sẽ gửi tới agent này."],
    [c("/claude -- <question>"), "Luôn được coi là câu hỏi, kể cả khi mở đầu giống một lệnh cài đặt (xem bên dưới)."],
    [c("/discuss <question>"), "Hai agent cùng đi đến một câu trả lời chung: " + link("docs/discuss", "thảo luận") + "."],
    [c("/pipeline <task>"), "Chạy pipeline cho tác vụ: " + link("docs/pipeline", "pipeline") + "."],
    [c("/team <request>"), "Giao yêu cầu cho một team; sau đó bạn trao đổi với PM của team: " + link("docs/team", "chế độ team") + "."],
    [c("/research <question>"), "Giao câu hỏi cho một team research; sau đó bạn trao đổi với advisor của team: " + link("docs/research", "chế độ research") + "."],
    ["Menu người nhận (desktop, VS Code)", "<em>Codex</em> hoặc <em>Claude</em>: áp dụng cho các tin nhắn tiếp theo. <em>Discuss</em>, <em>Pipeline</em>, <em>Team</em> hoặc <em>Research</em>: chỉ áp dụng cho tin nhắn kế tiếp, giống các lệnh ở trên. Lệnh gõ tay được ưu tiên hơn menu. Terminal không có menu: hãy gõ lệnh."],
  ],
})}
${p("Khi một lượt chạy team hoặc research đang làm việc hay đang chờ bạn, tin nhắn thường sẽ gửi tới PM hoặc advisor của lượt chạy đó, và ô người nhận hiện <em>PM</em> hoặc <em>Advisor</em>. Mỗi câu trả lời hiện đầy đủ, đúng một lần, kèm biểu tượng của nhà cung cấp (Anthropic hoặc OpenAI) và model đã dùng. Agent cũng có thể hỏi bạn trước khi trả lời: " + link("docs/questions", "câu hỏi từ agent") + ".")}
${note(p(c("/claude model opus") + " đổi model của Claude, vì nội dung khớp đúng với cài đặt đó. " + c("/claude model which is best for this repo?") + " thì không khớp, nên được gửi nguyên văn cho Claude dưới dạng câu hỏi. " + link("docs/slash-commands#settings", "Lệnh cài đặt") + "."))}`,
    },
    {
      id: "context",
      title: "Mỗi agent thấy gì",
      html: `${ul([
  `Cả hai agent nhận toàn bộ cuộc trò chuyện, tối đa 120.000 ký tự. Các lượt trao đổi cũ hơn bị bỏ nguyên cả lượt, và chat sẽ báo việc này.`,
  `${c("/pipeline <task>")} đưa cho mọi bước của lượt chạy những gì đã nói trước tác vụ, cùng những gì các tác vụ pipeline trước đó trong cuộc trò chuyện đã làm.`,
  `Mỗi workspace chỉ chạy một việc tại một thời điểm, dù mở bao nhiêu cửa sổ. Trong VS Code và ứng dụng desktop, các tab cuộc trò chuyện trả lời song song; một lệnh ${c("/pipeline")} thứ hai sẽ báo lượt chạy của cuộc trò chuyện nào đang diễn ra. ${link("docs/workspace#windows", "Nhiều cửa sổ")}.`,
])}`,
    },
    {
      id: "models",
      title: "Model",
      html: `${p("Ô nhập hiển thị model của cả hai agent. Trước câu trả lời đầu tiên, AgentDuo tra model mà không cần gọi model: với Codex, dùng " + c("codex doctor --json") + " (kèm các ghi đè " + c("-c") + ", " + c("--enable") + " và " + c("--disable") + " của bạn); với Claude, đọc từ " + c("--model") + ", " + c("ANTHROPIC_MODEL") + " và các tệp cài đặt của Claude Code.")}
${ul([
  `Alias trong cài đặt Claude hiện thành ${c("default → sonnet (configured alias)")} cho đến khi câu trả lời đầu tiên của Claude cho biết model chính xác.`,
  `Nếu Codex dùng ${c("--profile")}, model hiện là chưa xác định, kèm lý do: ${c("codex doctor")} không nhận profile.`,
  `Mỗi câu hỏi và mỗi lượt chạy đều tra lại, nên khi bạn sửa ${c("~/.codex/config.toml")} hay tệp cài đặt của Claude, thay đổi sẽ hiện từ câu hỏi hoặc lượt chạy kế tiếp.`,
  `Để đổi model chỉ trong AgentDuo, dùng ${c("/claude model <name>")} hoặc ${c("/codex model <name> [effort]")}. ${link("docs/configuration", "Cấu hình")}.`,
])}`,
    },
    {
      id: "mentions",
      title: "Gắn tệp của workspace bằng @",
      html: `${p("Gõ " + c("@") + " trong ô nhập để mở danh sách tệp và thư mục của workspace: cấp trên cùng, thư mục xếp trước. Gõ thêm chữ, danh sách sẽ lọc còn các đường dẫn chứa những chữ đó theo đúng thứ tự, khớp nhất xếp đầu, giống quick-open.")}
${ul([
  `${kbd("↑")} ${kbd("↓")} để chọn; ${kbd("Tab")} mở thư mục (rồi hiện các mục bên trong) hoặc chèn tệp; ${kbd("Enter")} chèn đường dẫn và đóng danh sách; ${kbd("Esc")} đóng danh sách.`,
  `Đường dẫn có khoảng trắng được đặt trong dấu ngoặc kép: ${c('@"my docs/notes.md"')}.`,
  `Danh sách lấy từ những gì Git liệt kê trong workspace (tệp đã theo dõi, và tệp chưa theo dõi mà Git không bỏ qua). Ngoài repository, danh sách là kết quả duyệt thư mục, bỏ qua ${c(".git")} và ${c("node_modules")}. Các lượt chạy của AgentDuo không bao giờ có trong danh sách.`,
  "Tính năng này hoạt động như nhau trong terminal, VS Code và ứng dụng desktop.",
])}
${code("/claude Why does @src/auth/session.ts refresh twice? Compare with @tests/auth/", { label: "duo" })}
${p("Tin nhắn giữ nguyên " + c("@path") + " như bạn gõ. Prompt gửi đi có thêm danh sách các tệp và thư mục được gắn mà có thật trong workspace, tối đa 50 mục, để agent tự đọc bằng công cụ của mình. Đường dẫn không tồn tại và mọi thứ nằm ngoài workspace đều bị loại khỏi danh sách. Khác với " + link("docs/attachments", "tệp đính kèm") + ", không có gì được sao chép: agent đọc tệp ở trạng thái tại lúc nó mở ra xem. Thẻ @ dùng được trong câu hỏi, " + c("/discuss") + ", tác vụ " + c("/pipeline") + " (prompt đầu tiên trong session của mỗi agent) và ghi chú.")}`,
    },
    {
      id: "notes",
      title: "Tin nhắn khi pipeline đang chạy",
      html: `${p("Khi một bước pipeline đang chạy, những gì bạn gõ trở thành ghi chú, và mọi bước từ bước kế tiếp trở đi đều nhận ghi chú đó. Lúc này " + c("/claude") + ", " + c("/codex") + ", " + c("/pipeline") + " và " + c("/discuss") + " không chạy mà báo workspace đang bận. Tệp bạn đính kèm sẽ đi cùng ghi chú.")}`,
    },
    {
      id: "stop",
      title: "Dừng một câu trả lời",
      html: `${p(kbd("Esc") + " (hoặc Stop trong ứng dụng desktop và VS Code) dừng việc đang chạy. Câu trả lời hoặc cuộc thảo luận bị dừng sẽ kết thúc luôn, và không phần nào của nó được đưa vào cuộc trò chuyện. Bước pipeline bị dừng thì vẫn resume được: " + link("docs/decisions-resume#stop", "Dừng và resume") + ".")}`,
    },
    {
      id: "new",
      title: "Bắt đầu lại: /new",
      html: `${p(c("/new") + " mở một cuộc trò chuyện mới trong cùng cửa sổ: các agent không còn thấy những gì đã nói hay đã làm trước đó và bắt đầu session mới, còn tin nhắn của bạn sẽ gửi tới Codex. Cuộc trò chuyện bạn vừa rời vẫn được lưu và vẫn có trong danh sách.")}
${ul([
  "Các tệp đang chờ gửi bị gỡ bỏ, và chat cho biết đó là những tệp nào.",
  `Lượt chạy của cuộc trò chuyện bạn vừa rời vẫn giữ các tệp của nó và vẫn resume được ở đó; từ cuộc trò chuyện mới, dùng ${c("/resume <run id>")} để tiếp tục lượt chạy này.`,
  `Lệnh bị từ chối khi đang có việc chạy: hãy nhấn ${kbd("Esc")} trước.`,
  "Trong ứng dụng desktop và VS Code, nút <em>New conversation</em> (+) cũng mở một cuộc trò chuyện mới, bên cạnh các cuộc đang có.",
])}`,
    },
    {
      id: "history",
      title: "Lịch sử và tiếp tục cuộc trò chuyện",
      html: `${p("Cuộc trò chuyện được lưu trong thư mục runs, tại " + c(".agentduo/runs/conversations/<id>/") + ": nội dung đã nói, các câu hỏi bạn đã trả lời, các tệp đính kèm và log của từng lần gọi. Giao diện nào cũng liệt kê mọi cuộc trò chuyện của workspace, bất kể cuộc trò chuyện được bắt đầu ở đâu. Mở một cuộc trò chuyện là tiếp tục nó: câu hỏi kế tiếp mang theo những gì đã nói, và mỗi agent làm tiếp trong session của riêng mình. " + link("docs/workspace#follow", "Tiếp tục ở cửa sổ khác") + ".")}
${h3("history-desktop", "Ứng dụng desktop")}
${ul([
  "Thanh bên liệt kê các cuộc trò chuyện của từng dự án; mục <em>Conversations</em> ở trên cùng chứa các chat không gắn với dự án nào. Bấm vào một cuộc trò chuyện để tiếp tục.",
  "Sau khi khởi động lại, các cuộc trò chuyện mở lại với nội dung đã hiển thị và bản nháp của chúng.",
])}
${h3("history-vscode", "VS Code")}
${ul([
  "Mỗi cuộc trò chuyện là một tab; VS Code mở lại các tab này sau khi reload hoặc khởi động lại. View Conversations liệt kê các cuộc trò chuyện của workspace, cả đang mở lẫn đã đóng; mở một cuộc đã đóng để làm tiếp.",
  "Mỗi tab giữ tối đa 400 mục và khoảng 2.000.000 ký tự câu trả lời. Các lượt cũ hơn bị bỏ nguyên cả lượt, kèm thông báo cho biết log đầy đủ nằm ở đâu; câu trả lời mới nhất luôn được giữ.",
])}
${h3("history-terminal", "Terminal")}
${ul([
  `Gõ riêng ${c("duo")} để bắt đầu một cuộc trò chuyện mới; ${c("/new")} mở thêm một cuộc khác trong cùng phiên.`,
  `${c("duo chat --list")} liệt kê các cuộc trò chuyện đã lưu, mới nhất ở trên; cuộc nào đang được dùng ở nơi khác sẽ được đánh dấu kèm process id. ${c("duo chat <id>")} (hoặc vài ký tự đầu của id, hoặc ${c("latest")}) mở cuộc trò chuyện đó cùng lịch sử của nó.`,
])}
${code(`duo chat --list
duo chat latest`, { lang: "sh", label: "Terminal" })}`,
    },
    {
      id: "archive",
      title: "Lưu trữ và xóa",
      html: `${p("Lưu trữ đưa cuộc trò chuyện ra khỏi danh sách (và khỏi " + c("latest") + ") mà vẫn giữ nguyên vẹn: nội dung đã nói, log và tệp đều còn. Xóa thì gỡ cuộc trò chuyện cùng log và tệp đính kèm, và không hoàn tác được. Lượt chạy giữ bản sao riêng của những gì nó đã dùng, nên cả lưu trữ lẫn xóa đều không ảnh hưởng tới lượt chạy nào.")}
${table({
  caption: "Lưu trữ, khôi phục và xóa ở từng giao diện",
  head: ["Giao diện", "Lưu trữ", "Xem cuộc trò chuyện đã lưu trữ, khôi phục, xóa"],
  rows: [
    ["Ứng dụng desktop", "Nút lưu trữ trên dòng của cuộc trò chuyện ở thanh bên", "<em>Archived conversations</em>, tức nút lưu trữ bên cạnh dấu +: bấm vào một cuộc để khôi phục và mở; <em>Restore: back in the list</em>; <em>Delete with its logs and files…</em>, sau một bước xác nhận"],
    ["VS Code", "<em>Archive Conversation</em> trên dòng của cuộc trò chuyện trong view Conversations", "<em>Archived Conversations</em> trên thanh tiêu đề của view: chọn một cuộc để khôi phục và mở, hoặc dùng nút <em>Restore</em> và <em>Delete</em> của cuộc đó; khi xóa sẽ có bước hỏi lại"],
    ["Terminal", c("duo chat --archive <id>"), c("duo chat --list --archived") + "; " + c("duo chat --restore <id>") + "; " + c("duo chat --delete <id>") + ", lệnh này hỏi lại trước khi xóa, hoặc nhận " + c("--yes") + " ở nơi không thể hỏi"],
  ],
})}
${ul([
  "Cuộc trò chuyện đang có agent làm việc, hoặc đang chờ bạn, chỉ được lưu trữ hay xóa sau khi việc đó xong.",
  "Ứng dụng desktop và VS Code chỉ xóa cuộc trò chuyện đã lưu trữ; " + c("duo chat --delete") + " xóa được mọi cuộc trò chuyện.",
  "Nếu một cuộc trò chuyện đã lưu trữ vẫn đang mở ở đâu đó và có việc mới trong đó, nó sẽ trở lại danh sách, và chat sẽ báo việc này.",
  `Nếu một cửa sổ vẫn đang hiện cuộc trò chuyện đã bị xóa ở nơi khác, cửa sổ đó không gửi thêm gì vào cuộc trò chuyện này và không bao giờ ghi lại nó: dùng ${c("/new")} để mở cuộc khác.`,
])}`,
    },
    {
      id: "home-folder",
      title: "Chat không gắn với dự án",
      html: `${p("Cuộc trò chuyện và " + c("/discuss") + " chạy được trong mọi thư mục, có Git hay không. Khi không mở thư mục nào, ứng dụng desktop và tiện ích VS Code làm việc trong thư mục home của bạn, giống " + c("duo") + " khi bạn khởi động nó tại đó. Vì vậy các cuộc trò chuyện này và cấu hình của chúng nằm trong " + c("~/.agentduo") + ". Pipeline không cần repository Git, nhưng cần một thư mục dự án: trong thư mục home, pipeline bị từ chối và bạn sẽ được yêu cầu mở một thư mục. " + link("docs/workspace#no-repository", "Thư mục không có repository Git") + ".")}`,
    },
  ],
  related: ["docs/discuss", "docs/pipeline", "docs/attachments", "docs/workspace", "docs/slash-commands"],
});
