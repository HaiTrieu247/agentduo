export default ({ c, link, p, ul, steps, note, table, h3 }) => ({
  title: "Bắt đầu với ứng dụng desktop",
  description: "Cài AgentDuo trên macOS, Windows hoặc Linux, qua bước kiểm tra lần đầu, chat, mở dự án, chạy team hoặc research, mở tệp từ chat, và tìm các lượt chạy cùng Settings.",
  lead: p("Ứng dụng desktop là AgentDuo trong một cửa sổ riêng: dự án và cuộc trò chuyện ở thanh bên, chat ba bên ở giữa, và một bảng bên phải cho lượt chạy (kế hoạch, thay đổi, kiểm tra, báo cáo) và cho các tệp bạn mở từ chat."),
  sections: [
    {
      id: "install",
      title: "Cài ứng dụng",
      html: `${p("Tải trình cài đặt cho hệ thống của bạn từ " + link("download#desktop", "trang tải xuống") + ": .dmg cho macOS (Apple silicon hoặc Intel), .exe cho Windows x64, AppImage hoặc .deb cho Linux x86_64.")}
${note(p("Ứng dụng Mac đã phát hành chưa được notarize và trình cài đặt Windows chưa được ký mã, nên Gatekeeper hoặc SmartScreen sẽ cảnh báo lần đầu. Trang tải xuống hướng dẫn cách mở."), "warning")}
${p("Bản thân ứng dụng không cần Node.js. Nó cần Claude Code và Codex đã được cài và đăng nhập: " + link("learn/prerequisites", "Bạn cần chuẩn bị gì") + ".")}`,
    },
    {
      id: "first-run",
      title: "Kiểm tra lần đầu",
      html: `${p("Ở lần khởi động đầu tiên, ứng dụng kiểm tra " + c("claude") + " và " + c("codex") + " mà không gọi model. Mỗi thẻ cho biết CLI đang thiếu, đã cài, đã đăng nhập, chưa đăng nhập, hay không thể kiểm tra.")}
${ul([
  "Khi đã đăng nhập, thẻ hiển thị email đăng nhập, hoặc <em>API</em> nếu dùng API key hay nhà cung cấp đám mây, cùng gói nếu CLI báo cáo. Nó không bao giờ hiển thị key.",
  `Khi thiếu hoặc chưa đăng nhập, thẻ liên kết đến hướng dẫn cài đặt và nêu lệnh đăng nhập: ${c("claude")} rồi ${c("/login")}, hoặc ${c("codex login")}. Hãy đăng nhập trong terminal, rồi chọn <em>Recheck</em>.`,
  `Nếu CLI được cài ở nơi ứng dụng không tìm, hãy chọn binary của nó trên thẻ. Lựa chọn được lưu thành ${c("claude.bin")} hoặc ${c("codex.bin")} trong cấu hình người dùng, mà mọi giao diện đều đọc.`,
])}
${p("Sau đó bạn có thể vào thẳng một cuộc chat, hoặc chọn thư mục dự án trước.")}`,
    },
    {
      id: "conversations",
      title: "Chat không cần dự án",
      html: `${p("Ứng dụng mở một cuộc chat mà không hỏi thư mục. Các cuộc chat này được liệt kê dưới <em>Conversations</em> ở đầu thanh bên; nút đó đưa bạn quay lại chúng từ bất kỳ dự án nào.")}
${ul([
  `Chúng làm việc trong thư mục home của bạn, nên lịch sử mặc định được lưu dưới ${c("~/.agentduo/runs")}, và chúng trở lại sau khi khởi động lại cùng các bản nháp.`,
  `Tin nhắn thường và ${c("/discuss")} dùng được ở đó. Pipeline không chạy ngay trong thư mục home: hãy mở một thư mục dự án cho nó (không cần kho Git).`,
  `Nút lưu trữ trên dòng của một cuộc trò chuyện đưa nó ra khỏi danh sách, nguyên vẹn. Nút lưu trữ cạnh <strong>+</strong> liệt kê các cuộc đã lưu trữ: khôi phục một cuộc, hoặc xóa nó cùng log và tệp sau khi xác nhận.`,
])}`,
    },
    {
      id: "composer",
      title: "Trò chuyện với cả hai agent",
      html: `${p("Composer ở phía dưới là nơi bạn viết. Bên dưới ô nhập:")}
${table({
  caption: "Các điều khiển của composer",
  head: ["Điều khiển", "Chức năng"],
  rows: [
    ["Recipient and model", "Tin nhắn tiếp theo gửi cho ai (Codex trong cuộc trò chuyện mới) và dùng model nào. Menu của nó chuyển giữa Codex và Claude, hoặc biến tin nhắn tiếp theo thành câu hỏi <em>Discuss</em>, tác vụ <em>Pipeline</em>, yêu cầu <em>Team</em> hay câu hỏi <em>Research</em>."],
    ["Permission mode", "Chế độ của Claude trong chat và ở bước implement của pipeline: Manual (hỏi trước mỗi lần sửa), Edit automatically, hoặc Auto. Shift+Tab trong composer chuyển sang chế độ kế tiếp."],
    ["Attach", "Thêm tệp và ảnh: chọn tệp, dán ảnh, hoặc kéo thả tệp vào composer."],
    ["Send / Stop", "Khi có thứ đang chạy và ô nhập trống, Send trở thành Stop; Esc cũng làm như vậy."],
  ],
})}
${p("Lệnh gõ trực tiếp được ưu tiên hơn menu: " + c("/claude <question>") + ", " + c("/codex <question>") + ", " + c("/discuss <question>") + ", " + c("/pipeline <task>") + ", " + c("/team <request>") + ", " + c("/research <question>") + ". Gõ " + c("/") + " để xem tất cả. " + link("docs/conversations", "Conversations") + " trình bày đầy đủ về chat.")}
${p("Khi có điều chỉ bạn biết mà sẽ làm thay đổi kết quả, agent hỏi bạn bằng một biểu mẫu phía trên composer: mỗi câu hỏi kèm các lựa chọn, và một ô cho lời của chính bạn. Nút Submit chỉ bật khi mọi câu hỏi đã có câu trả lời, và không có gì được chọn sẵn thay bạn. " + link("docs/questions", "Câu hỏi từ agent") + ".")}`,
    },
    {
      id: "projects",
      title: "Mở một dự án",
      html: `${steps([
  ["Chọn Open project…", p("ở thanh bên, và chọn một thư mục bằng bộ chọn thư mục của hệ thống. Thư mục không cần là kho Git: trong thư mục không có kho, pipeline giữ các snapshot trong một kho riêng của AgentDuo, bên ngoài thư mục. " + link("docs/workspace", "Workspace và cửa sổ") + ".")],
  ["Làm việc trong đó", p("Dự án có các cuộc trò chuyện và lịch sử riêng. Mỗi dự án chạy engine riêng ở nền, nên chuyển sang dự án hoặc cuộc trò chuyện khác vẫn để cái đầu tiên tiếp tục làm việc, và bản nháp được giữ nguyên.")],
  ["Để ý chấm tròn", p("Một chấm nhấp nháy chậm đánh dấu dự án hoặc cuộc trò chuyện có agent đang làm việc. Một nhãn đếm số câu hỏi đang chờ bạn.")],
])}`,
    },
    {
      id: "inspector",
      title: "Kế hoạch, thay đổi và kiểm tra",
      html: `${p("Inspector là bảng bên phải (ẩn nó bằng nút của nó, hoặc kéo mép trái để đổi độ rộng). Các tab đầu tiên hiển thị lượt chạy của cuộc trò chuyện hiện tại:")}
${ul([
  "<strong>Plan</strong>: kế hoạch mà các agent đã thống nhất.",
  "<strong>Changes</strong>: mỗi tệp thay đổi dưới dạng diff theo dòng giữa các snapshot của lượt chạy. Diff bạn đang xem được giữ nguyên khi một vòng mới bắt đầu; <em>Newest changes</em> so sánh với snapshot mới nhất. Nút mở trên dòng của một tệp mở tệp đó, như hiện tại, trong một tab của bảng.",
  "<strong>Checks</strong>: giai đoạn của lượt chạy và các gate cùng kết thúc của nó đã được kiểm chứng trên mã nào, rồi kết quả các gate của bạn.",
  "<strong>Report</strong>: báo cáo của lượt chạy, bản review và phản hồi về kế hoạch. Các liên kết đến tệp trong đó cũng mở trong bảng.",
])}`,
    },
    {
      id: "open-files",
      title: "Mở tệp và liên kết từ chat",
      html: `${p("Một liên kết đến tệp trong câu trả lời của agent, tin nhắn của PM trong team, phần bàn giao của một bước, hay trong kế hoạch hoặc báo cáo, mở bằng một cú nhấp, trong một tab riêng của bảng bên phải, cạnh chat:")}
${ul([
  "Tệp Markdown mở ở dạng đã định dạng, và bạn sửa ngay tại chỗ. Mọi tệp văn bản khác mở trong trình soạn mã (Monaco). Ảnh và các tệp nhị phân khác không mở.",
  "Trong trình soạn mã, các dòng đã đổi so với Git HEAD được đánh dấu; với tệp mở từ <em>Changes</em> của một lượt chạy, đó là các dòng đã đổi từ khi lượt chạy bắt đầu.",
  "Không có gì được ghi cho đến khi bạn bấm <strong>Lưu</strong>, và chỉ ghi vào đúng tệp đó. Tệp đã đổi trên đĩa từ khi bạn mở sẽ không bị ghi đè trừ khi bạn chọn vậy.",
  "Đóng một tab còn chỉnh sửa chưa lưu, đóng cửa sổ, thoát hoặc khởi động lại để cập nhật đều hỏi trước: <strong>Lưu</strong>, <strong>Bỏ thay đổi</strong> hoặc <strong>Tiếp tục chỉnh sửa</strong>.",
  "Liên kết đến trang web (http hoặc https) mở trong trình duyệt của bạn. Trong tệp Markdown, ⌘+click (Ctrl+click) hoặc nút <strong>Mở</strong> trên thanh liên kết sẽ đi theo liên kết.",
])}
${p("Các tab tệp vẫn mở dù chat đang hiển thị cuộc trò chuyện hay dự án nào.")}`,
    },
    {
      id: "team-research",
      title: "Team và research",
      html: `${p("Hai loại công việc nữa chạy bên cạnh pipeline. Chọn <em>Team</em> hoặc <em>Research</em> trong menu người nhận, hoặc gõ lệnh:")}
${ul([
  `${c("/team <request>")} giao yêu cầu cho một team agent. Bạn chỉ nói chuyện với PM của nó; các thành viên làm việc trong worktree riêng, và kết quả được ghi vào thư mục của bạn khi bạn chấp nhận. ${link("docs/team", "Chế độ team")}.`,
  `${c("/research <question>")} giao một câu hỏi nghiên cứu cho một team research. Bạn chỉ nói chuyện với advisor của nó, và giai đoạn 1 kết thúc bằng một hồ sơ (dossier) trong thư mục của bạn; thí nghiệm và bài báo chỉ tiếp theo khi bạn đồng ý. ${link("docs/research", "Chế độ research")}.`,
])}
${p("Một thẻ trong chat cho biết mỗi công việc đang ở đâu và ai đang làm. Settings → Team và Settings → Configuration → Research đặt ai đảm nhận vai trò nào (xem bên dưới).")}`,
    },
    {
      id: "stop-and-resume",
      title: "Dừng, thoát và tiếp tục",
      html: `${ul([
  "Stop (hoặc Esc) kết thúc thứ đang chạy. Một câu trả lời bị dừng chỉ đơn giản kết thúc; một bước pipeline bị dừng có thể được tiếp tục.",
  "Thanh bên liệt kê các lượt chạy đã dừng hoặc đang chờ của dự án dưới <em>Resumable runs</em>. Một cú nhấp tiếp tục lượt chạy trong cuộc trò chuyện đã bắt đầu nó (lượt chạy bắt đầu bằng " + c("duo run") + ", vốn không có cuộc trò chuyện nào, thì trong một cuộc mới).",
  "Mỗi lượt chạy thuộc về cuộc trò chuyện đã bắt đầu nó: " + c("/resume") + " trong một cuộc trò chuyện chỉ tiếp tục lượt chạy của chính cuộc đó. Để tiếp tục lượt khác, dùng " + c("/resume <run id>") + ".",
  "Thoát ứng dụng dừng mọi lượt chạy, trả lời các câu hỏi đang mở như khi tắt máy, và giải phóng khóa của từng dự án. Lượt chạy đang diễn ra vẫn có thể tiếp tục, cả từ terminal hoặc VS Code.",
])}
${p(link("docs/decisions-resume", "Quyết định, dừng và tiếp tục") + " giải thích điều gì xảy ra với từng loại công việc.")}`,
    },
    {
      id: "settings-and-usage",
      title: "Cài đặt, mức dùng và cập nhật",
      html: `${p("<strong>Settings</strong> là nút ở cuối thanh bên. Các tab của nó:")}
${table({
  caption: "Các tab của Settings",
  head: ["Tab", "Chứa gì"],
  rows: [
    ["General", "Giao diện và cỡ chữ, tin nhắn của cuộc trò chuyện mới gửi cho ai, <em>Usage summary</em> dưới Token usage, và Updates."],
    ["Claude &amp; Codex", "Một thẻ cho mỗi CLI: tài khoản, gói, đường dẫn, phiên bản và giới hạn, cách nó được cài, cùng các nút Update (hoặc Install) và Doctor (bên dưới)."],
    ["Configuration", "Một tab cho mỗi agent (Claude Code, Codex), <em>Workflow roles</em> (chế độ pipeline, ai xây dựng và ai kiểm chứng, câu hỏi từ agent), <em>Rounds &amp; limits</em> (có thẻ <em>Budget per pipeline run</em>) và <em>Research</em> (giới hạn, nguồn và danh sách <em>Members</em>). Mỗi thay đổi được lưu ngay vào phạm vi chọn ở trên cùng: <em>All projects</em>, <em>This project</em> hoặc <em>Until app closes</em>."],
    ["Team", "Team mà " + c("/team") + " chạy: bảng <em>Team</em> gồm các thành viên (<em>Add a member</em>, hoặc <em>Start from agentduo’s team</em>) và bảng <em>Roles</em>, rồi các văn bản danh tính của từng thành viên."],
    ["Data &amp; storage", "Nơi lưu các lượt chạy và cuộc trò chuyện, và nơi ứng dụng giữ dữ liệu riêng."],
    ["Diagnostics", "Các phiên bản, PATH mà agent nhận được và nguồn của từng mục, cả hai CLI, và các kiểm tra của " + c("duo doctor") + ", kèm <em>Export</em>."],
    ["About", "Phiên bản ứng dụng cùng các phiên bản Electron, Chromium và Node, các liên kết và giấy phép."],
  ],
})}
${p(link("docs/configuration#desktop-settings", "Settings trong ứng dụng desktop") + " giải thích các phạm vi và khi nào một thay đổi có hiệu lực.")}
${h3("cli-cards", "Thẻ của một CLI: Update, Install, Doctor")}
${ul([
  "Thẻ cho biết CLI được cài theo cách nào và phiên bản mới nhất trên npm (chỉ tên gói được gửi đi).",
  "<strong>Update</strong> (<strong>Install</strong> khi thiếu CLI) chạy lệnh ứng với cách cài đó, hiển thị đầy đủ trước khi chạy: " + c("claude update") + " cho trình cài riêng của Claude Code, " + c("npm install --global …@latest") + " cho bản cài bằng npm, " + c("brew upgrade") + " cho Homebrew. Lệnh chỉ chạy khi bạn xác nhận, tối đa 10 phút; sau đó cả hai CLI được kiểm tra lại và Doctor của CLI đó chạy. Các lệnh gọi đang chạy giữ phiên bản lúc chúng bắt đầu.",
  "Cách cài khác (tiện ích của một trình soạn thảo, winget, binary của riêng bạn) không có nút: <em>How to update</em> mở trang cài đặt của CLI.",
  "<strong>Doctor</strong> kiểm tra một CLI như " + c("duo doctor") + " (tìm thấy, phiên bản, các cờ AgentDuo truyền cho nó), không cần dự án và không gọi model.",
])}
${h3("budget-card", "Ngân sách của một lượt chạy pipeline")}
${p("Thẻ <em>Budget per pipeline run</em> (Configuration → Rounds &amp; limits) giới hạn toàn bộ một lượt chạy: số token, chi phí theo CLI báo cáo, số lệnh gọi agent và số phút làm việc. Mỗi giới hạn tắt cho đến khi bạn đặt. Lượt chạy chạm một giới hạn sẽ dừng với " + c("budget_exhausted") + " và giữ nguyên mọi thứ; <em>Resume</em> cho thêm một phần hạn mức cho mỗi giới hạn đã chạm. Thay đổi áp dụng cho các lượt chạy bắt đầu sau đó. " + link("faq#budget", "Vì sao lượt chạy của tôi dừng?") + ".")}
${h3("usage-updates", "Mức dùng và cập nhật")}
${ul([
  "<strong>Account &amp; Usage</strong>, phía trên Settings: email của từng agent và mức giới hạn gói đã dùng. " + link("docs/accounts-usage", "Account &amp; Usage") + ".",
  "<strong>Updates</strong>: ứng dụng kiểm tra GitHub Releases. Ở nơi nó không tự cài được bản cập nhật (bản Mac không có Developer ID), nó thông báo cho bạn có phiên bản mới. " + link("docs/desktop-updates", "Cập nhật desktop") + ".",
])}`,
    },
  ],
  related: ["download", "docs/conversations", "docs/configuration", "docs/data-diagnostics"],
  next: p(link("learn/first-task", "Chạy tác vụ đầu tiên của bạn") + ": một dự án nhỏ, một test gate và một lượt chạy pipeline đầy đủ."),
});
