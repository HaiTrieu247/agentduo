export default ({ c, kbd, link, code, p, ul, table, note, h3 }) => ({
  title: "Dòng lệnh",
  description: "Mọi lệnh và tùy chọn của duo: chat và cuộc trò chuyện đã lưu, run, team, research, resume (quyết định và câu trả lời), status, list, stats, doctor, init, phím tắt và các mã thoát.",
  lead: p("Gói npm cài một chương trình dưới hai tên, " + c("duo") + " và " + c("agentduo") + ". Gõ " + c("duo") + " không kèm gì sẽ mở chat; kèm một nhiệm vụ thì nó chạy pipeline một lần rồi thoát."),
  sections: [
    {
      id: "commands",
      title: "Các lệnh",
      html: `${table({
  caption: "Các lệnh của duo",
  head: ["Lệnh", "Tác dụng"],
  rows: [
    [c("duo"), "Mở " + link("docs/conversations", "chat") + " trong một cuộc trò chuyện mới ở workspace này (chỉ trong terminal tương tác)."],
    [c("duo chat [conversation]"), "Mở chat trong một cuộc trò chuyện mới, hoặc trong một cuộc đã lưu: id của nó, phần đầu của id, hoặc " + c("latest") + ", kể cả cuộc bắt đầu trong VS Code hay ứng dụng desktop. " + link("docs/cli#conversations", "Cuộc trò chuyện đã lưu") + "."],
    [c("duo chat --list") + ", " + c("--archive") + ", " + c("--restore") + ", " + c("--delete"), "Liệt kê các cuộc trò chuyện đã lưu, hoặc lưu trữ (archive), khôi phục hay xóa một cuộc, mà không mở chat."],
    [c('duo "<task>"') + ", " + c('duo run "<task>"'), "Bắt đầu một lượt chạy pipeline với nhiệm vụ đó, hiển thị đến khi xong rồi thoát với " + link("docs/cli#exit-codes", "mã thoát") + " của nó."],
    [c('duo team "<request>"'), "Mở chat và giao yêu cầu cho một " + link("docs/team", "team") + ": bạn nói chuyện với PM của nó."],
    [c('duo research "<question>"'), "Mở chat và giao câu hỏi cho một " + link("docs/research", "team research") + ": bạn nói chuyện với advisor của nó."],
    [c("duo resume [runId]"), "Tiếp tục lượt chạy gần nhất, hoặc lượt được nêu tên, có thể kèm câu trả lời cho quyết định đang chờ hoặc cho các câu hỏi của agent."],
    [c("duo status [runId]"), "Hiển thị pha, số vòng, chi phí và token, các bước gần nhất và thư mục chứa file của một lượt chạy; với lượt đang chờ câu trả lời, hiển thị các câu hỏi và một file câu trả lời mẫu để điền."],
    [c("duo list"), "Liệt kê các lượt chạy pipeline của workspace này: id, pha, lần cập nhật cuối và nhiệm vụ."],
    [c("duo stats"), "Tổng hợp các lượt chạy pipeline của workspace này theo chế độ mà chúng kết thúc: số lời gọi, thời gian, tỉ lệ đạt ngay lần đầu, số quyết định, chi phí."],
    [c("duo doctor"), "Kiểm tra các CLI, cấu hình và workspace mà không gọi model nào."],
    [c("duo init"), "Tạo " + c(".agentduo/config.yaml") + " và " + c(".agentduo/.gitignore") + "; ở thư mục không có repository Git, nó đề nghị chạy " + c("git init") + ", dù không gì cần đến nó."],
    [c("duo --help") + ", " + c("duo <command> --help"), "In cách dùng."],
    [c("duo -V") + ", " + c("duo --version"), "In phiên bản."],
  ],
})}
${p(c("duo") + " và " + c("agentduo") + " là cùng một chương trình: mọi ví dụ trên trang này đều chạy được với cả hai tên.")}`,
    },
    {
      id: "options",
      title: "Tùy chọn chung",
      html: `${p("Lệnh nào cũng nhận các tùy chọn này, đặt trước hay sau tên lệnh đều được (" + c("duo --dir ../api list") + " và " + c("duo list --dir ../api") + " là như nhau).")}
${table({
  caption: "Tùy chọn mọi lệnh đều nhận",
  head: ["Tùy chọn", "Tác dụng"],
  rows: [
    [c("--dir <path>"), "Workspace: chính thư mục này, không phải thư mục gốc của repository phía trên. Mặc định: thư mục hiện tại."],
    [c("--config <path>"), "File cấu hình dùng thay cho " + c("<dir>/.agentduo/config.yaml") + ". Cấu hình người dùng vẫn được đọc trước."],
    [c("--plain"), "In từng dòng thuần có dấu thời gian thay cho giao diện terminal trực tiếp. Đây là mặc định khi stdout không phải terminal, khi " + c("CI=true") + ", hoặc khi tiến trình chạy nền (" + c("duo … &") + ")."],
    [c("-v") + ", " + c("--verbose"), "Hiển thị mọi hoạt động của agent, kể cả suy nghĩ."],
    [c("--no-color"), "Tắt màu. Đặt biến môi trường " + c("NO_COLOR") + " cũng có tác dụng tương tự."],
  ],
})}
${table({
  caption: "Tùy chọn của các lệnh bắt đầu hoặc tiếp tục công việc",
  head: ["Tùy chọn", "Lệnh", "Tác dụng"],
  rows: [
    [c("--task-file <file>"), c("duo") + ", " + c("duo run"), "Đọc nhiệm vụ từ một file. Nếu có cả từ ngữ trên dòng lệnh, nội dung file nằm sau chúng."],
    [c("--mode <mode>"), c("duo") + ", " + c("duo run") + ", " + c("duo chat"), link("docs/pipeline#modes", "Chế độ pipeline") + " của các lượt chạy bắt đầu từ giờ: " + c("auto") + ", " + c("fast") + ", " + c("balanced") + " hoặc " + c("deep") + ", thay cho " + c("pipeline.mode") + ". Một lượt chạy đã bắt đầu thì giữ chế độ của riêng nó."],
    [c("--accept-edits"), c("duo") + ", " + c("duo run") + ", " + c("duo resume") + ", " + c("duo chat") + ", " + c("duo team") + ", " + c("duo research"), "Bước implement sửa file mà không hỏi: chế độ " + c("acceptEdits") + " của Claude, giống " + c("/mode acceptEdits") + " trong chat. Với lệnh mở chat, nó đặt chế độ cho chat."],
    [c("--decision <decision>"), c("duo resume"), "Trả lời một lượt chạy đang chờ bạn: " + c("resume") + ", " + c("revise") + " hoặc " + c("abort") + "."],
    [c("--note <text>"), c("duo resume"), "Chỉ dẫn cho các agent, được ghi lại cùng quyết định. Chỉ dùng kèm " + c("--decision") + "."],
    [c("--answers <file>"), c("duo resume"), "Trả lời các câu hỏi mà lượt chạy đang chờ, từ một file JSON (" + c("duo status") + " in ra file mẫu). Không dùng chung với " + c("--decision") + ". " + link("docs/cli#answers", "Trả lời câu hỏi") + "."],
    [c("--reload-config"), c("duo resume"), "Dùng cấu hình hiện tại thay cho cấu hình lúc lượt chạy bắt đầu."],
    [c("--json"), c("duo stats"), "In các con số dưới dạng JSON."],
  ],
})}
${p("Các tùy chọn của " + c("duo chat") + " để quản lý cuộc trò chuyện đã lưu nằm ở " + link("docs/cli#conversations", "Cuộc trò chuyện đã lưu") + ".")}`,
    },
    {
      id: "chat",
      title: "Chat: duo",
      html: `${p(c("duo") + " không kèm nhiệm vụ sẽ mở chat, nhưng chỉ ở nơi có người gõ được: một terminal tương tác, chạy ở foreground, ngoài CI, không có " + c("--plain") + ". Ở nơi khác, nó dừng với mã thoát 1 và yêu cầu một nhiệm vụ. " + c("duo chat") + ", " + c("duo team") + " và " + c("duo research") + " cũng vậy.")}
${ul([
  "Chat mở được trong mọi thư mục, kể cả khi thiếu CLI, thiếu " + c("git") + " hay không có repository; mỗi câu hỏi kiểm tra CLI của agent nhận nó, và " + c("/discuss") + " cũng không cần git. " + c("/pipeline") + " và " + c("/team") + " kiểm tra rằng " + c("git") + " đã được cài và thư mục là nơi một lượt chạy chấp nhận: " + link("docs/workspace", "Workspace và cửa sổ") + ".",
  "Chat chỉ giữ khóa của workspace trong lúc công việc của nó đang chạy (một câu trả lời, một cuộc thảo luận, một lượt chạy, kể cả lúc chúng chờ bạn). Chat đang rảnh không giữ gì, nên trong lúc đó một cửa sổ khác, hoặc một " + c("duo run") + ", vẫn làm việc được trong cùng workspace.",
  "Khi thoát (" + c("/quit") + ", hoặc " + kbd("Ctrl") + "+" + kbd("C") + " hai lần), pipeline đang chạy dừng ở bước hiện tại, lượt chạy team hay research đang chạy cũng dừng; chúng vẫn tiếp tục được. Mã thoát là 0.",
])}
${p("Mọi thứ bạn gõ trong chat được mô tả ở " + link("docs/slash-commands", "Lệnh gạch chéo") + ".")}`,
    },
    {
      id: "conversations",
      title: "Cuộc trò chuyện đã lưu: duo chat",
      html: `${code("duo chat --list\nduo chat latest\nduo chat 20261208-1015\nduo chat --archive latest\nduo chat --list --archived\nduo chat --delete 20261208-1015 --yes", { lang: "sh", label: "Terminal" })}
${table({
  caption: "duo chat và các tùy chọn của nó",
  head: ["Lệnh", "Tác dụng"],
  rows: [
    [c("duo chat"), "Mở chat trong một cuộc trò chuyện mới, như " + c("duo") + "."],
    [c("duo chat <conversation>"), "Mở một cuộc trò chuyện đã lưu: id của nó, phần đầu của một id (bị từ chối nếu khớp nhiều cuộc), hoặc " + c("latest") + " (cuộc được thay đổi gần nhất). Cuộc trò chuyện mà một AgentDuo khác đang làm việc trong đó sẽ bị từ chối cho đến khi việc đó xong."],
    [c("--list"), "Liệt kê các cuộc trò chuyện đã lưu của workspace này, mới nhất trước: id, lần cập nhật cuối, tiêu đề, và tiến trình đang dùng nó."],
    [c("--list --archived"), "Liệt kê các cuộc trò chuyện đã lưu trữ."],
    [c("--archive <conversation>"), "Lưu trữ một cuộc trò chuyện: nó rời khỏi danh sách, nguyên vẹn."],
    [c("--restore <conversation>"), "Đưa một cuộc trò chuyện đã lưu trữ trở lại danh sách."],
    [c("--delete <conversation>"), "Xóa một cuộc trò chuyện cùng log và file đính kèm của nó, sau khi hỏi; không thể hoàn tác. Khi không có terminal để hỏi, cần " + c("--yes") + "."],
    [c("--yes"), "Đi kèm " + c("--delete") + ": không hỏi."],
  ],
})}
${ul([
  "Mỗi lần chỉ dùng một trong " + c("--archive") + ", " + c("--restore") + " và " + c("--delete") + ". Các tùy chọn này và " + c("--list") + " không cần terminal tương tác.",
  "Danh sách này giống với sidebar của ứng dụng desktop và danh sách cuộc trò chuyện của VS Code: cuộc bắt đầu ở nơi này mở được ở nơi kia. Xem thêm ở " + link("docs/conversations", "Cuộc trò chuyện") + ".",
])}`,
    },
    {
      id: "team-research",
      title: "Team và research: duo team và duo research",
      html: `${code('duo team "Add a CSV export to the reports page"\nduo research "How can LLM judges be made robust to position bias?"', { lang: "sh", label: "Terminal" })}
${ul([
  c("duo team <request>") + " mở chat trong một cuộc trò chuyện mới và gửi " + c("/team <request>") + " như thể bạn đã gõ nó; " + c("duo research <question>") + " làm tương tự với " + c("/research <question>") + ". Từ đó bạn nói chuyện với PM của team, hoặc advisor của team research.",
  "Giống chat, chúng cần một terminal tương tác. Chúng nhận các tùy chọn chung và " + c("--accept-edits") + ".",
  "Team kiểm tra " + c("git") + " như pipeline, cùng các CLI mà thành viên của nó dùng; lượt chạy research kiểm tra CLI của các thành viên. Ai trong mỗi team lấy từ cấu hình: " + link("docs/config-reference#team", "team") + " và " + link("docs/config-reference#research", "research") + ".",
  "Các lệnh chat của mỗi chế độ, và " + c("/resume") + " để tiếp tục một lượt đã dừng: " + link("docs/slash-commands#team", "/team") + ", " + link("docs/slash-commands#research", "/research") + ". Các chế độ hoạt động ra sao: " + link("docs/team", "Chế độ team") + ", " + link("docs/research", "Chế độ research") + ".",
])}`,
    },
    {
      id: "run",
      title: "Bắt đầu lượt chạy: duo \"<task>\" và duo run",
      html: `${code('duo "Add refresh tokens to the auth service"\nduo run "Fix the flaky upload test" --accept-edits\nduo run --mode fast "Fix the typo in the README"\nduo --task-file task.md\nduo -- "-x is ignored by the parser"', { lang: "sh", label: "Terminal" })}
${ul([
  "Nhiệm vụ là mọi từ sau lệnh, nối lại với nhau. Nhiệm vụ bắt đầu bằng " + c("-") + " sẽ bị đọc thành tùy chọn: hãy đặt " + c("--") + " trước nó.",
  "Một từ duy nhất gần giống tên lệnh (" + c("duo stauts") + ") bị từ chối thay vì được gửi đi như một nhiệm vụ tốn tiền; " + c("duo run <word>") + " vẫn chạy nó.",
  "Trước khi bắt đầu, " + c("git") + " phải được cài (không cần repository), thư mục phải là nơi một lượt chạy chấp nhận, và CLI của builder và verifier phải tìm thấy được; nếu không, lượt chạy không bắt đầu (mã thoát 1). Ở thư mục không có repository, lượt chạy giữ các snapshot trong một repository riêng của AgentDuo, nằm ngoài thư mục đó; nó từ chối thư mục home của bạn, và thư mục chứa thư mục dữ liệu của AgentDuo. " + link("docs/workspace", "Workspace và cửa sổ") + ".",
  c("duo run") + " bị từ chối khi một lượt chạy khác, hoặc công việc của một chat đang mở (một câu trả lời, một cuộc thảo luận, một lượt chạy), đang giữ workspace.",
  "Lượt chạy có thư mục riêng trong thư mục runs (" + link("docs/data-diagnostics#run-files", "file của lượt chạy") + ") và giữ cấu hình lúc bắt đầu trong " + c("config.json") + ".",
])}
${p("Diễn biến tiếp theo được mô tả ở " + link("docs/pipeline", "Pipeline") + ".")}`,
    },
    {
      id: "terminal-run",
      title: "Theo dõi lượt chạy trong terminal",
      html: `${p("Trong terminal tương tác, lượt chạy có một màn hình cập nhật trực tiếp. Các phím sau dùng được khi nó đang chạy:")}
${table({
  caption: "Phím khi theo dõi lượt chạy",
  head: ["Phím", "Tác dụng"],
  rows: [
    [kbd("v"), "Hiện hoặc ẩn mọi hoạt động của agent, như " + c("--verbose") + "."],
    [kbd("q"), "Dừng sau bước đang chạy. Lượt chạy vẫn tiếp tục được (mã thoát 130)."],
    [kbd("Ctrl") + "+" + kbd("C"), "Dừng ngay agent hoặc gate đang chạy; bước đó sẽ chạy lại khi tiếp tục (mã thoát 130)."],
    [kbd("Ctrl") + "+" + kbd("C") + " hai lần", "Kết thúc các agent và thoát ngay (mã thoát 130)."],
  ],
})}
${ul([
  "Khi lượt chạy cần bạn, một menu thay cho màn hình: Resume, Revise (kèm ghi chú), xem plan, review, phản hồi về plan hoặc diff stat, Abort, hoặc Decide later. " + kbd("Ctrl") + "+" + kbd("C") + " tại menu cũng có nghĩa là Decide later (mã thoát 2). Xem " + link("docs/decisions-resume", "Quyết định và tiếp tục") + ".",
  "Trong terminal, các yêu cầu cấp quyền của Claude đến tay bạn, cả ở chế độ plain. Ở nơi không ai trả lời được (CI, pipe, chạy nền), Claude tự từ chối và lượt chạy báo các công cụ bị từ chối: " + link("docs/permissions", "Quyền") + ".",
  "Câu hỏi của các agent cũng được hỏi trong terminal, khi " + c("clarification.enabled") + " bật. Ở nơi không ai trả lời được, Claude không được dùng công cụ hỏi, còn câu hỏi của planner được lưu lại: lượt chạy dừng với " + c("clarification_required") + " (mã thoát 2) cho đến khi " + c("duo resume") + " trả lời chúng. " + link("docs/questions", "Câu hỏi từ agent") + ".",
  "Ở chế độ plain, lượt chạy cần quyết định sẽ thoát với mã 2; trả lời bằng " + c("duo resume --decision …") + ".",
])}`,
    },
    {
      id: "resume",
      title: "Tiếp tục lượt chạy: duo resume",
      html: `${code('duo resume\nduo resume 20261031-101500-add-refresh-tokens\nduo resume --decision revise --note "Keep the old endpoint until v2"\nduo resume --answers answers.json\nduo resume --reload-config', { lang: "sh", label: "Terminal" })}
${ul([
  "Không có id, lệnh tiếp tục lượt chạy pipeline gần nhất trong thư mục runs. Bước bị ngắt giữa chừng sẽ chạy lại. Lượt chạy team và research được tiếp tục trong chat, bằng " + c("/resume") + ".",
  "Lượt chạy giữ cấu hình lúc bắt đầu (" + c("config.json") + " của nó). " + c("--reload-config") + " dùng các file cấu hình hiện tại của bạn và lưu nó làm cấu hình của lượt chạy.",
  c("--decision") + " trả lời lượt chạy đang chờ ở " + c("HUMAN_REVIEW") + ": " + c("resume") + " đi tiếp, " + c("revise") + " quay lại lập plan với ghi chú của bạn, " + c("abort") + " kết thúc lượt chạy (mã thoát 3). Lượt chạy không chờ quyết định sẽ từ chối (mã thoát 1).",
  c("--note") + " chỉ được chấp nhận khi đi kèm " + c("--decision") + ", và không bao giờ được đọc như câu trả lời cho một câu hỏi.",
  "Lượt chạy thuộc về workspace nơi nó bắt đầu. Tiếp tục nó từ workspace khác sẽ bị từ chối; hãy chạy từ đó, hoặc truyền " + c("--dir") + ".",
  "Nó cần các CLI và giữ khóa của workspace. Lượt chạy giữ các snapshot ở nơi nó bắt đầu (repository của thư mục, hoặc repository riêng của AgentDuo) và kiểm tra chúng trước bước kế tiếp; nếu không dùng được, lượt chạy được để nguyên và lệnh thoát với mã 1.",
])}
${h3("answers", "Trả lời câu hỏi: --answers")}
${p("Lượt chạy dừng với " + c("clarification_required") + " đang chờ câu trả lời của bạn. " + c("duo resume") + " trong terminal sẽ hỏi chúng; ở nơi khác, " + c("duo status") + " in ra các câu hỏi, id của các lựa chọn và một file câu trả lời mẫu. Với mỗi câu hỏi, điền " + c("options") + " bằng id lựa chọn, " + c("other") + " bằng lời của bạn, hoặc cả hai:")}
${code('{\n  "requestId": "clq-3f9a2c41b7d0",\n  "answers": {\n    "q1": { "options": ["q1o2"], "other": null },\n    "q2": { "options": [], "other": "Keep the v1 endpoint until March" }\n  }\n}', { lang: "json", label: "answers.json" })}
${p("File trả lời cho một yêu cầu khác, nêu một lựa chọn mà câu hỏi không có, hoặc bỏ trống một câu hỏi sẽ bị từ chối, và lượt chạy tiếp tục chờ. " + c("--answers") + " và " + c("--decision") + " không dùng chung; " + c("--decision abort") + " kết thúc lượt chạy mà không cần câu trả lời. Xem thêm ở " + link("docs/questions", "Câu hỏi từ agent") + ".")}
${note(p("Trong chat, " + c("/resume") + " làm việc tương tự và nhận một ghi chú hoặc id lượt chạy: " + link("docs/slash-commands#runs", "/resume") + "."))}`,
    },
    {
      id: "inspect",
      title: "Xem các lượt chạy: duo status, duo list và duo stats",
      html: `${p(c("duo status [runId]") + " hiển thị lượt chạy gần nhất, hoặc lượt được nêu tên: pha, số phiên bản kế hoạch và số vòng sửa so với giới hạn, các finding còn mở, chế độ và số liệu (chế độ và lý do chọn, mỗi lần nâng chế độ, lần đổi vai, các vòng sửa), chi phí và token, ngân sách, mười hai bước gần nhất, các cảnh báo và thư mục của nó. Lượt chạy đang chờ bạn còn hiện lý do và lệnh " + c("duo resume") + " để trả lời; lượt đang chờ câu trả lời thì hiện các câu hỏi, kèm file câu trả lời mẫu.")}
${p(c("duo list") + " in mỗi lượt chạy pipeline một dòng, từ thư mục runs của workspace này.")}
${p(c("duo stats") + " tổng hợp các lượt chạy pipeline của workspace theo chế độ mà chúng kết thúc, mỗi chế độ một dòng và một dòng cho tất cả: số lời gọi agent và token mỗi lượt chạy, trung vị và phân vị 95 của số phút làm việc của các lượt chạy kết thúc ở DONE, tỉ lệ lượt chạy được duyệt ngay ở bản review đầu tiên, số lượt chạy cần một vòng sửa, số quyết định mỗi lượt chạy, tỉ lệ được kiểm chứng (code cuối cùng đạt các gate và được duyệt) và chi phí của mọi lượt chạy chia cho số lượt kết thúc ở DONE (Codex không báo chi phí nên các lời gọi của nó được đếm riêng). Một lượt chạy đã được nâng chế độ được tính vào chế độ nó kết thúc. " + c("--json") + " chỉ in các con số.")}
${p("Không lệnh nào trong số này gọi agent hay cần repository Git. Trạng thái của lượt chạy team là " + c("/team status") + " trong chat, của lượt chạy research là " + c("/research status") + ".")}`,
    },
    {
      id: "setup",
      title: "Thiết lập: duo doctor và duo init",
      html: `${h3("doctor", "duo doctor")}
${p("Kiểm tra các CLI, cấu hình và workspace mà không gọi model, mỗi mục kiểm tra in một dòng: " + c("✓") + " đạt, " + c("✗") + " một mục bắt buộc không đạt, " + c("!") + " cảnh báo. Cuối cùng là " + c("doctor: ready") + " (mã thoát 0) hoặc " + c("doctor: problems found") + " (mã thoát 1). Hãy chạy nó sau khi nâng cấp Codex hoặc Claude Code.")}
${h3("init", "duo init")}
${ul([
  "Tạo " + c(".agentduo/config.yaml") + " trong workspace, với mọi key đều được comment, hoặc giữ nguyên file đã có.",
  "Gợi ý các gate nó phát hiện được (các script " + c("test") + ", " + c("lint") + " và " + c("typecheck") + " trong package.json, pytest, go test, cargo test, target test trong Makefile), ở dạng đã comment.",
  "Tạo " + c(".agentduo/.gitignore") + " để dữ liệu lượt chạy không vào Git.",
  "Ở thư mục không có repository Git, nó cho biết lượt chạy pipeline không cần repository (AgentDuo giữ snapshot trong một repository riêng, nằm ngoài thư mục), và trong terminal vẫn đề nghị chạy " + c("git init") + ". Khi thư mục là nơi một lượt chạy từ chối, nó nói lý do.",
])}`,
    },
    {
      id: "exit-codes",
      title: "Mã thoát",
      html: `${table({
  caption: "Mã thoát",
  head: ["Mã", "Ý nghĩa"],
  rows: [
    [c("0"), "Xong: lượt chạy đạt " + c("DONE") + ", hoặc lệnh (" + c("status") + ", " + c("list") + ", " + c("init") + ", " + c("doctor") + " báo ready, chat, " + c("--help") + ") thành công."],
    [c("1"), "Lỗi cấu hình hoặc môi trường: tùy chọn hay cấu hình không hợp lệ, thiếu nhiệm vụ, không đọc được file nhiệm vụ hay file câu trả lời, thiếu CLI, thiếu " + c("git") + " hoặc thư mục bị từ chối, workspace đang bận, " + c("doctor") + " phát hiện vấn đề, quyết định hay câu trả lời mà lượt chạy không nhận, chat mà không có terminal tương tác. Không có gì mới được chạy."],
    [c("2"), "Lượt chạy đang chờ bạn (" + c("HUMAN_REVIEW") + "): một quyết định hoặc câu trả lời cho câu hỏi, ở chế độ plain hoặc sau Decide later. Trả lời bằng " + c("duo resume") + "."],
    [c("3"), "Lượt chạy đã bị hủy (abort)."],
    [c("130"), "Lượt chạy đã dừng (" + kbd("q") + ", " + kbd("Ctrl") + "+" + kbd("C") + ", một tín hiệu). Có thể tiếp tục."],
  ],
})}
${code('duo --plain "Upgrade the logger"\ncase $? in\n  0) echo done ;;\n  2) duo status ;;          # waiting for a decision or answers\n  130) duo resume ;;        # stopped; continue it\nesac', { lang: "sh", label: "Terminal" })}`,
    },
  ],
  related: ["learn/cli", "docs/slash-commands", "docs/decisions-resume", "docs/questions", "docs/workspace", "troubleshooting"],
});
