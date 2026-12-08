export default ({ c, link, code, p, ul, table, note, h3 }) => ({
  title: "Workspace và cửa sổ",
  description: "Thư mục AgentDuo làm việc, lượt chạy pipeline trong thư mục không có repository Git, và cách duo, VS Code và ứng dụng desktop thay phiên nhau dùng chung một workspace.",
  lead: p("Workspace là thư mục AgentDuo làm việc. Nhiều cửa sổ có thể cùng mở một workspace: " + c("duo") + " trong terminal, VS Code và ứng dụng desktop. Các cửa sổ thay phiên nhau làm việc, và mỗi cuộc trò chuyện hay lượt chạy đều có thể tiếp tục ở bất kỳ cửa sổ nào."),
  sections: [
    {
      id: "workspace",
      title: "Workspace",
      html: `${table({
  caption: "Workspace trong từng giao diện",
  head: ["Giao diện", "Workspace"],
  rows: [
    [c("duo"), "Thư mục nơi bạn chạy lệnh, hoặc " + c("--dir PATH") + ". Một thư mục con trong repository cũng có thể là một workspace riêng."],
    ["Ứng dụng desktop", "Thư mục của dự án. <em>Conversations</em>, tức các cuộc trò chuyện không thuộc dự án nào, làm việc trong thư mục home của bạn."],
    ["VS Code", "Thư mục đang mở (khi đang mở nhiều thư mục, chọn một bằng <em>Choose Workspace Folder</em>). Nếu không mở thư mục nào, workspace là thư mục home của bạn."],
  ],
})}
${ul([
  "Cả hai agent chạy ở đó, và mọi lệnh Git của lượt chạy cũng chạy ở đó.",
  `${c(".agentduo/")}, nơi chứa cấu hình của dự án và các lượt chạy, nằm ở đó.`,
  `Diff mà verifier nhận chỉ gồm thay đổi bên trong workspace. Nếu agent sửa tệp bên ngoài (ở chỗ khác trong cùng repository), AgentDuo cảnh báo trên màn hình và trong báo cáo, kèm đường dẫn tương đối so với workspace (${c("../shared/x.ts")}), nhưng không dừng lượt chạy.`,
])}`,
    },
    {
      id: "no-repository",
      title: "Thư mục không có repository Git",
      html: `${table({
  caption: "Mỗi loại công việc cần gì",
  head: ["Công việc", "Cần"],
  rows: [
    ["Chat, " + c("/discuss"), "Thư mục nào cũng được. Hoàn toàn không cần Git."],
    ["Lượt chạy pipeline (" + c("/pipeline") + ", " + c('duo "<task>"') + ")", "Lệnh " + c("git") + ", nhưng không cần repository: không phải chạy " + c("git init") + "."],
    ["Lượt chạy team (" + c("/team") + ")", "Như trên, và cần Git 2.38 trở lên. " + link("docs/team", "Chế độ team") + "."],
  ],
})}
${p("Lượt chạy pipeline dùng Git để chụp snapshot và tính diff các tệp của bạn. Trong một repository, lượt chạy lưu snapshot ngay trong repository đó, dưới dạng các commit không thuộc nhánh nào, nằm dưới " + c("refs/agentduo/<run id>/") + ": index, HEAD và các nhánh của bạn không bao giờ bị đụng tới. Trong thư mục không có repository, lượt chạy lưu snapshot trong một repository bare riêng, tạo cho lượt chạy đó, và báo cho bạn khi bắt đầu. Không có gì được tạo trong thư mục của bạn: không " + c(".git") + ", không index.")}
${h3("internal-repository", "Repository riêng của AgentDuo")}
${ul([
  `<strong>Ở đâu</strong>: ${c("repositories/<id>.git")} trong thư mục dữ liệu của AgentDuo (${link("docs/data-diagnostics#data-folder", "vị trí thư mục này")}). Lượt chạy ghi repository này vào ${c("state.json")}. Mỗi lần mở repository, lượt chạy kiểm tra xem đó có đúng là repository của mình không và các snapshot có còn nguyên vẹn không, rồi mới làm tiếp.`,
  `<strong>Chứa gì</strong>: mọi tệp trong workspace, theo đúng cách ${c("git add")} chọn tệp. Các tệp ${c(".gitignore")} của bạn được tuân theo, kể cả các tệp nằm trong thư mục con. Dữ liệu của lượt chạy, ${c(".claude/settings.local.json")} và mọi ${c(".git")} đều bị loại ra. Tệp của repository lồng bên trong được chụp như tệp thường, dù đã commit hay chưa; bản thân repository lồng đó được giữ nguyên.`,
  `<strong>Đọc repository</strong>: việc tiếp tục lượt chạy, diff stat trong báo cáo, ${c("/diff")} và <em>Changes</em> trong VS Code và ứng dụng desktop đều đọc repository riêng của lượt chạy, kể cả khi sau đó thư mục được ${c("git init")}. Nếu repository đó không còn, lượt chạy báo cho bạn và chờ: ${c("--decision abort")} vẫn kết thúc được lượt chạy.`,
  `<strong>Diff</strong>: verifier nhận diff trong prompt, và toàn bộ diff của mỗi lần review được lưu thành ${c("diff.r<round>.patch")} trong thư mục của lượt chạy. Báo cáo hiện lệnh ${c("git --git-dir … diff")} để đọc các snapshot từ bất kỳ đâu.`,
  `<strong>Codex</strong> không chịu khởi động bên ngoài repository, nên các lời gọi Codex ở đó được thêm ${c("--skip-git-repo-check")}. Đây là cờ giao thức, không phải quyền: trong repository, cờ này không thay đổi gì.`,
])}
${h3("refused", "Khi lượt chạy bị từ chối")}
${ul([
  `<strong>Thiếu Git</strong>: “Git is not installed (or not on PATH)”. Hãy cài Git; chat và ${c("/discuss")} vẫn chạy được khi không có Git.`,
  "<strong>Thư mục home của bạn</strong>, khi thư mục này không nằm trong repository nào: hãy mở một thư mục dự án thay thế.",
  "<strong>Thư mục chứa thư mục dữ liệu của AgentDuo</strong>: snapshot sẽ chứa chính nó.",
  "<strong>Repository mà Git không dùng được</strong> (quyền sở hữu đáng ngờ, bị hỏng): AgentDuo báo lại những gì Git báo, thay vì che lỗi bằng một repository riêng.",
])}
${note(p("Thư mục lớn không có " + c(".gitignore") + " (có " + c("node_modules") + ", output build) sẽ bị chụp snapshot toàn bộ, tốn thời gian và dung lượng. Repository của AgentDuo vẫn còn sau lượt chạy để bạn đọc lại lịch sử: khi không còn cần lượt chạy đó, hãy tự xóa repository. " + c("duo doctor") + " cho biết snapshot của lượt chạy sẽ được lưu ở đâu, và " + c("duo init") + " đề nghị chạy " + c("git init") + ", dù lượt chạy không cần đến."))}`,
    },
    {
      id: "windows",
      title: "Làm việc từ nhiều cửa sổ",
      html: `${p(c("duo") + ", tiện ích VS Code và ứng dụng desktop có thể cùng mở một workspace một lúc, và bạn có thể chuyển qua lại giữa chúng mà không phải thoát cái đang dùng.")}
${h3("lease", "Mỗi lúc một việc, chỉ giữ khóa khi việc đang chạy")}
${p("Khi bắt đầu một việc, cửa sổ giữ workspace (khóa " + c(".agentduo/runs/.lock") + ") và cuộc trò chuyện đang làm (" + c(".agentduo/runs/conversations/<id>/.lock") + "), rồi trả lại ngay khi xong việc:")}
${ul([
  "một câu trả lời: từ lúc bạn gửi đến khi câu trả lời được lưu;",
  `một ${c("/discuss")}: đến hết lượt cuối;`,
  "một lượt chạy pipeline: từ lúc bắt đầu đến khi xong hoặc dừng.",
])}
${p("Trong lúc việc đó còn câu hỏi, lời hỏi quyền hay quyết định đang chờ bạn, các khóa vẫn được giữ. <em>Decide later</em>, " + c("Esc") + " hoặc Stop sẽ kết thúc việc chờ: trạng thái lượt chạy được lưu, các agent dừng, và workspace được trả lại. Cửa sổ đang rảnh không giữ gì, nên bạn không bao giờ cần " + c("/quit") + " để làm việc ở nơi khác.")}
${h3("busy", "Khi cửa sổ khác đang làm việc")}
${ul([
  "Bạn vẫn đọc, cuộn, gõ và đính kèm tệp được. Thanh thông báo cho biết tiến trình nào đang làm việc, và trong cuộc trò chuyện nào.",
  "Tin nhắn bạn gửi lúc này sẽ không đi: cửa sổ báo điều đó (“Nothing was sent, and nothing there is interrupted”) và trả tin nhắn về ô nhập cùng các tệp đính kèm, để bạn gửi lại khi việc kia xong.",
  `${c('duo "<task>"')} và ${c("duo resume")} cũng báo như vậy và thoát với mã 1.`,
])}
${h3("follow", "Tiếp tục cuộc trò chuyện ở nơi khác")}
${ul([
  `Thanh bên của ứng dụng desktop, view Conversations của VS Code và ${c("duo chat --list")} hiện mọi cuộc trò chuyện của workspace, dù cuộc trò chuyện bắt đầu ở đâu. ${link("docs/conversations#history", "Danh sách và lịch sử")}.`,
  "Mở một cuộc trò chuyện là tiếp tục cuộc trò chuyện đó, với đủ những gì đã nói, các câu hỏi bạn đã trả lời, người nhận, và session riêng của các agent. Nhờ vậy mỗi agent làm tiếp từ chỗ đã dừng và chỉ được báo những gì nó chưa thấy.",
  "Tab đang mở và đang rảnh sẽ cập nhật theo những gì cửa sổ khác viết vào cuộc trò chuyện của tab, trong vòng khoảng hai giây, mà không đụng tới nội dung bạn đang gõ hay các tệp đang chờ trong ô soạn tin. Câu trả lời đưa ra trong terminal hiện lên mà không kèm hoạt động của công cụ; phần đó chỉ cửa sổ đã chạy câu trả lời mới hiện.",
  `${c("duo chat <id>")} (hoặc phần đầu của id, hoặc ${c("latest")}) từ chối mở cuộc trò chuyện mà cửa sổ khác đang làm việc trong đó, kèm lý do.`,
])}
${h3("window-settings", "Cài đặt giữa các cửa sổ")}
${p("Cài đặt được lưu vào tệp (" + c("--save") + ", " + c("--global") + ", Settings của ứng dụng desktop) sẽ đến mọi cửa sổ trước lời gọi agent kế tiếp hoặc việc mới của cửa sổ đó, theo thời điểm thông thường: " + link("docs/configuration", "khi nào thay đổi có hiệu lực") + ". Cài đặt đổi mà không lưu chỉ có tác dụng trong cửa sổ đã đổi nó, và ở đó được ưu tiên hơn các tệp.")}
${h3("crashed", "Giới hạn và cửa sổ bị sập")}
${ul([
  "Việc đang chạy không bao giờ chuyển sang cửa sổ khác: hãy dừng việc đó ở cửa sổ đang chạy nó.",
  "Hai cửa sổ không bao giờ cùng làm việc trong một workspace. Trong một cửa sổ VS Code hay trong ứng dụng desktop, nhiều tab vẫn có thể trả lời song song, và mỗi lúc chạy một pipeline.",
  "Cửa sổ bị sập hoặc bị kill sẽ để lại khóa; cửa sổ kế tiếp bắt đầu làm việc thấy tiến trình giữ khóa không còn, nên tiếp quản các khóa đó.",
])}`,
    },
    {
      id: "runs",
      title: "Mỗi lượt chạy thuộc về một cuộc trò chuyện",
      html: `${p("Lượt chạy pipeline, team hay research đều thuộc về cuộc trò chuyện đã bắt đầu nó. Khi đã dừng hoặc đang chờ, lượt chạy có thể được tiếp tục từ bất kỳ cửa sổ nào, nhưng chỉ từ chính cuộc trò chuyện của nó, trừ khi bạn chỉ định lượt chạy cụ thể:")}
${table({
  caption: "Cách từng giao diện chọn lượt chạy để tiếp tục",
  head: ["Ở đâu", "Áp dụng cho"],
  rows: [
    [c("/resume") + " trong chat", "Lượt chạy đã dừng hoặc đang chờ của chính cuộc trò chuyện này, không bao giờ của cuộc trò chuyện khác: nếu không có, lệnh báo như vậy. " + c("/resume <run id>") + " tiếp tục lượt chạy có id đó."],
    [c("/team abort"), "Lượt chạy team của cuộc trò chuyện này."],
    ["Ứng dụng desktop, <em>Resumable runs</em>", "Mở cuộc trò chuyện của lượt chạy và tiếp tục lượt chạy ở đó. Lượt chạy không có cuộc trò chuyện (tạo bằng " + c("duo run") + ", hoặc có cuộc trò chuyện đã bị xóa) sẽ tiếp tục trong một cuộc trò chuyện mới, không bao giờ trong cuộc trò chuyện tình cờ đang mở."],
    ["VS Code, <em>Resume This Conversation’s Run</em>", "Lượt chạy của chính tab đó."],
    [c("duo resume"), "Lượt chạy mới nhất của workspace, hoặc " + c("duo resume <run id>") + "."],
  ],
})}
${code(`/resume
/resume 20261031-101500-add-refresh-tokens`, { label: "duo" })}
${p("Xem thêm: " + link("docs/decisions-resume#resume", "tiếp tục một lượt chạy") + ".")}`,
    },
  ],
  related: ["docs/conversations", "docs/decisions-resume", "docs/pipeline", "docs/data-diagnostics"],
});
