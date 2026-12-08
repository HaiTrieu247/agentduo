export default ({ c, link, code, ex, p, ul, table, steps, note, h3 }) => ({
  title: "Chế độ team",
  description: "Giao yêu cầu cho một team agent: một PM để bạn trao đổi, một techlead, các thành viên mỗi người một worktree Git, ba lần bạn duyệt, nhóm, quy tắc và cấu hình của team.",
  lead: p(c("/team <request>") + " giao yêu cầu cho cả một team agent, và từ lúc đó bạn chỉ trao đổi với PM. Techlead chia công việc thành các task, các thành viên xây dựng và kiểm thử song song, mỗi người trong một worktree Git riêng. Thư mục của bạn chỉ thay đổi khi bạn chấp nhận kết quả."),
  sections: [
    {
      id: "start",
      title: "Khởi động team",
      html: `${table({
  caption: "Các cách khởi động team",
  head: ["Ở đâu", "Cách làm"],
  rows: [
    ["Chat (mọi giao diện)", c("/team <request>") + ", hoặc chọn <em>Team</em> trong menu người nhận của ứng dụng desktop và VS Code: tin nhắn tiếp theo của bạn chính là yêu cầu"],
    ["Terminal", c('duo team "<request>"') + " mở chat và gửi sẵn " + c("/team <request>") + ". Lệnh nhận " + c("--accept-edits") + ", " + c("--dir") + " và " + c("--config") + " giống " + c("duo") + "."],
  ],
})}
${code("/team Add a CSV export to the reports page", { label: "duo" })}
${ul([
  "AgentDuo kiểm tra cấu hình team trước: nếu có lỗi, AgentDuo liệt kê ra và không khởi động team. AgentDuo phải tìm thấy CLI của mọi thành viên.",
  `Team gộp công việc của các thành viên bằng ${c("git merge-tree --write-tree")}, nên cần Git 2.38 trở lên; ${c("duo doctor")} có kiểm tra điều này (<em>git can merge a team's work (2.38 or later)</em>). Thư mục không cần là repository Git: xem ${link("docs/workspace", "workspace")}.`,
  "Khi bạn chưa lưu team nào (trong tệp cấu hình hoặc trong Settings → Team), " + c("/team") + " chạy team có sẵn của AgentDuo: một PM và một techlead chạy Codex, hai dev và một QA chạy Claude.",
  `Chat báo <em>The team takes it from here</em> kèm id của lượt chạy, ví dụ ${c("20261208-101500Z-add-a-csv-export-to-the-reports-page")}. Từ lúc đó, tin nhắn thường của bạn được gửi tới PM, và ô nhập hiện <em>PM</em>.`,
])}`,
    },
    {
      id: "flow",
      title: "Team làm việc ra sao",
      html: `${steps([
  ["Brief (INTAKE)", p("PM hỏi cho đến khi rõ mục tiêu, phạm vi, những gì nằm ngoài phạm vi, các ràng buộc và tiêu chí nghiệm thu, bằng lời hoặc bằng biểu mẫu câu hỏi. PM viết tất cả thành một bản brief và nhờ bạn duyệt.")],
  ["Kế hoạch (PLANNING)", p("Khi bạn duyệt brief, AgentDuo chụp snapshot thư mục của bạn (bản gốc). Techlead chia công việc thành các task. Mỗi task ghi rõ người nhận, các tester, những tệp hoặc vùng code mà task đụng tới, các task nó phụ thuộc, các tiêu chí nó phục vụ và trọng tâm kiểm thử. AgentDuo kiểm tra cấu trúc kế hoạch, PM đối chiếu kế hoạch với brief (mọi tiêu chí đều được đáp ứng, không có gì ngoài phạm vi), rồi trả kế hoạch lại hoặc trình cho bạn.")],
  ["Làm việc (EXECUTION)", p("Task bắt đầu khi các task nó phụ thuộc đã được merge và người nhận đang rảnh. Tối đa " + c("team.max_parallel") + " lời gọi tới thành viên chạy cùng lúc. Người nhận viết code, trong khi tester của task viết test dựa trên kế hoạch và các tiêu chí, không xem code. Sau đó code được review, AgentDuo gộp code và test thành một bản ứng viên (candidate), các tester chạy test trên bản đó (còn AgentDuo chạy các cổng kiểm tra của bạn). Bản ứng viên nào đạt thì được merge vào nhánh tích hợp của team.")],
  ["Kiểm tra tổng thể (INTEGRATION)", p("Khi mọi task đã được merge, các tester chạy mọi test và AgentDuo chạy mọi cổng kiểm tra trên toàn bộ kết quả. Chỗ nào thất bại được chuyển cho techlead, và techlead thêm task để sửa.")],
  ["Nghiệm thu (ACCEPTANCE)", p("PM báo cáo từng tiêu chí kèm bằng chứng, và bạn chấp nhận kết quả hoặc yêu cầu thay đổi.")],
  ["Áp dụng (APPLY, rồi DONE)", p("AgentDuo ghi kết quả vào thư mục của bạn, không commit gì: " + link("docs/team#apply", "ghi kết quả") + ".")],
])}`,
    },
    {
      id: "roles",
      title: "Ai làm gì",
      html: `${p("Mỗi vai trò thuộc một trong bốn loại (kind). Vai trò có sẵn của AgentDuo gồm " + c("pm") + ", " + c("techlead") + ", " + c("dev") + " và " + c("qa") + "; bạn có thể thêm vai trò khác (" + c("designer") + ", " + c("security") + "…), thuộc loại nào cũng được.")}
${table({
  caption: "Các loại vai trò",
  head: ["Loại", "Vai trò có sẵn của AgentDuo", "Nhiệm vụ"],
  rows: [
    [c("pm"), c("pm"), "Trao đổi với bạn: đặt câu hỏi, viết brief, đối chiếu kế hoạch với brief, báo bạn tiến độ công việc, trả lời câu hỏi của team hoặc hỏi bạn. Mỗi team có đúng một PM không thuộc nhóm nào."],
    [c("lead"), c("techlead"), "Lập kế hoạch các task và giao việc theo cấp bậc (và theo vai trò, nếu vai trò có mô tả), review code, quyết định cách xử lý khi có lỗi, trả lời câu hỏi của thành viên và giải quyết xung đột merge."],
    [c("worker"), c("dev"), "Nhận task và viết code trong worktree của mình."],
    [c("checker"), c("qa"), "Viết test cho task trong lúc task đang được code, dựa vào kế hoạch chứ không dựa vào code, rồi chạy test trên bản ứng viên."],
  ],
})}
${ul([
  `<strong>Review.</strong> Nếu cấp bậc của một thành viên không được phép review (${c("can_review: false")}: mặc định là junior và mid), một worker có cấp bậc được phép review sẽ review cho thành viên đó, chọn theo thứ tự: cùng nhóm, rồi cùng vai trò, rồi cấp bậc cao nhất. Nếu cấp bậc của thành viên được phép review, techlead review cho họ; khi không worker nào được phép review, techlead review cho tất cả. Yêu cầu sửa được trả về đúng thành viên đó, tối đa ${c("team.limits.max_review_rounds")} lần; sau đó techlead quyết định.`,
  `<strong>Khi có lỗi.</strong> Khi review vẫn chưa ngã ngũ hoặc một lần kiểm tra thất bại, techlead quyết định: cho thử lại kèm hướng dẫn, giao task cho worker khác (có thể ở cấp cao hơn), sửa test, hoặc hỏi PM. Mỗi task được thử tối đa ${c("team.limits.max_task_attempts")} lần.`,
  "<strong>Câu hỏi.</strong> Thành viên không bao giờ hỏi bạn. Câu hỏi của thành viên được gửi tới techlead; techlead trả lời hoặc hỏi PM; PM trả lời hoặc hỏi bạn. Câu trả lời đi ngược xuống theo đúng đường đó.",
  "<strong>Một đầu mối duy nhất.</strong> Lời của PM là văn bản duy nhất của agent được hiện trên màn hình. Các thông báo không do agent nào viết (chạm ngân sách, một agent bị lỗi) là của chính AgentDuo.",
])}`,
    },
    {
      id: "talking",
      title: "Trao đổi với PM trong lúc team làm việc",
      html: `${ul([
  "Tin nhắn của bạn được gửi tới PM, và PM trả lời ngay trong khi team vẫn làm việc. Lời làm rõ được chuyển thành ghi chú cho techlead. Thay đổi phạm vi được chuyển thành brief mới để bạn duyệt, rồi thành thay đổi trong kế hoạch.",
  "PM báo cho bạn các cột mốc (một task được merge, toàn bộ kết quả đạt) bằng lời của mình, nhiều nhất mỗi phút một lần.",
  `${c("/team status")} cho biết giai đoạn hiện tại, từng task với người nhận và tình trạng, cùng số lời gọi, chi phí và token đã dùng. ${c("/team members")} liệt kê team: vai trò, cấp bậc, CLI, model và effort của từng thành viên.`,
  "Trong terminal, phần chân màn hình hiện bảng công việc: giai đoạn, các task đã merge và từng thành viên đang làm. Trong ứng dụng desktop và VS Code, tin nhắn và tài liệu của PM (brief, kế hoạch, báo cáo nghiệm thu) nằm trên dòng thời gian, còn thẻ team chỉ đọc phía trên ô soạn tin cho biết ai đang làm gì, kèm bảng task.",
])}
${h3("files", "Tệp cho team")}
${p("Tệp bạn đính kèm vào yêu cầu hoặc vào tin nhắn gửi PM (ảnh chụp màn hình cần làm giống, bản đặc tả) được gửi tới mọi thành viên, giống cách các bước của pipeline nhận tệp: hình ảnh gửi dạng hình ảnh, tệp khác gửi theo đường dẫn. Lượt chạy giữ bản sao riêng trong thư mục " + c("attachments/") + ". Khi session của một thành viên được tiếp tục, session đó chỉ nhận những tệp chưa nhận. Cách đính kèm: " + link("docs/attachments", "tệp và hình ảnh") + ".")}`,
    },
    {
      id: "approvals",
      title: "Những lần bạn duyệt",
      html: `${p("Team dừng lại chờ bạn quyết định ba lần, luôn qua PM, dưới dạng câu hỏi có hai lựa chọn. Câu hỏi thứ tư chỉ xuất hiện khi thư mục của bạn xung đột với kết quả. Bạn trả lời như với " + link("docs/questions", "mọi câu hỏi khác từ agent") + ".")}
${table({
  caption: "Những câu team hỏi bạn",
  head: ["Câu hỏi", "Lựa chọn", "Sau đó"],
  rows: [
    ["Brief", "<em>Approve</em>, <em>Ask for changes</em>", "Approve: techlead lập kế hoạch (lời bạn viết thêm được gửi cho techlead dưới dạng ghi chú). Ask for changes: lời của bạn được gửi tới PM để PM sửa brief."],
    ["Plan", "<em>Approve</em>, <em>Ask for changes</em>", "Approve: team bắt đầu làm việc. Ask for changes: techlead lập lại kế hoạch theo lời bạn."],
    ["Acceptance", "<em>Accept</em>, <em>Ask for changes</em>", "Accept: kết quả được ghi vào thư mục của bạn. Ask for changes: nếu trong phạm vi, techlead thêm task; nếu vượt phạm vi, PM viết brief mới để bạn duyệt."],
    ["Conflicts", "<em>Let the techlead resolve it</em>, <em>Write it with conflict markers</em>", "Xuất hiện khi thư mục của bạn đã thay đổi trong lúc team làm việc và kết quả xung đột với thay đổi đó. Techlead giải quyết xung đột dựa trên các thay đổi của bạn, và kết quả được kiểm tra lại trước khi ghi; hoặc kết quả được ghi kèm dấu xung đột để bạn tự giải quyết."],
  ],
})}
${ul([
  `Nếu bạn hoãn câu hỏi hoặc đóng ứng dụng, team sẽ chờ: chat báo <em>The team waits (for your approval of the brief). /resume continues it.</em>, và ${c("/resume")} sẽ hỏi lại.`,
  `Yêu cầu xin ngoại lệ với quy tắc của team là một câu hỏi riêng: ${link("docs/team#exceptions", "ngoại lệ")}.`,
])}`,
    },
    {
      id: "stop",
      title: "Dừng, tiếp tục và hủy",
      html: `${table({
  caption: "Dừng và tiếp tục team",
  head: ["Thao tác", "Kết quả"],
  rows: [
    ["Esc (hoặc Stop)", "Các lời gọi đang chạy dừng lại, và team được lưu đúng ở chỗ đang làm."],
    [c("/resume"), "Tiếp tục lượt chạy team của cuộc trò chuyện này; " + c("/resume <message>") + " đồng thời nhắn thêm cho PM. Các lời gọi đang chạy dở được khởi động lại."],
    [c("/resume <run id>"), "Tiếp tục lượt chạy team có id đó."],
    [c("/team abort"), "Kết thúc lượt chạy team, dù đang chạy hay đã dừng. Không có gì từ lượt chạy đó được ghi vào thư mục của bạn."],
  ],
})}
${ul([
  `<strong>Ngân sách.</strong> Ngân sách của lượt chạy là ${c("limits.max_run_*")} của pipeline, tính chung cho mọi thành viên. Khi chạm một giới hạn, team dừng lại và báo cho bạn; ${c("/resume")} nâng mỗi giới hạn đã chạm thêm đúng lượng đã cấu hình.`,
  "<strong>Team tự dừng</strong> khi PM lỗi hai lần, vì ngoài PM không ai trao đổi được với bạn.",
  `<strong>Câu hỏi cho PM.</strong> Các trường hợp sau được chuyển lên PM: task đã hết vòng review hoặc hết lần thử; task thất bại theo cùng một kiểu sau hai vòng sửa; toàn bộ kết quả vẫn thất bại sau ${c("team.limits.max_task_attempts")} vòng sửa; khâu lập kế hoạch đã qua ${c("limits.max_planning_rounds")} bản kế hoạch mà chưa thống nhất; một thành viên lỗi hai lần; hoặc câu hỏi mà techlead không trả lời được. PM trả lời để công việc tiếp tục, hoặc hỏi bạn.`,
])}`,
    },
    {
      id: "folder",
      title: "Worktree, merge và thư mục của bạn",
      html: `${ul([
  `Mỗi thành viên làm việc trong một worktree Git riêng, nằm trong thư mục dữ liệu của AgentDuo: ${c("<data>/agentduo/teams/<run id>/<member>/")}. Ở đây ${c("<data>")} là ${c("$XDG_DATA_HOME")} hoặc ${c("~/.local/share")} trên macOS và Linux, và ${c("%LOCALAPPDATA%")} (nếu không có thì ${c("%APPDATA%")}) trên Windows. Task bắt đầu từ những gì đã được merge tới thời điểm đó.`,
  "AgentDuo chụp snapshot thư mục của bạn khi bạn duyệt brief (bản gốc), và chỉ ghi vào thư mục này để áp dụng kết quả bạn đã chấp nhận, hoặc để hoàn tác kết quả ấy.",
  `Các commit của team là ref dưới ${c("refs/agentduo/team/<run id>/")} (bản gốc, nhánh tích hợp, phần việc của từng task), không phải nhánh. Thành viên không cần commit.`,
  "AgentDuo merge mà không cần working tree. Xung đột được chuyển cho techlead giải quyết trong worktree của mình; cách giải quyết nào còn sót dấu xung đột sẽ bị từ chối.",
  `${link("docs/pipeline#gates", "Các cổng kiểm tra")} của bạn chạy trên mọi bản ứng viên và trên toàn bộ kết quả.`,
  `${c("team.worktree.setup")} chạy các lệnh một lần trong mỗi worktree mới (chẳng hạn ${c("npm ci")}); ${c("team.worktree.link")} dùng symlink để chia sẻ với mọi worktree những thư mục mà workspace của bạn bỏ qua (chẳng hạn ${c("node_modules")}). Mặc định cả hai đều rỗng: thành viên tự cài những gì cần.`,
  `${c(".claude/settings.local.json")} của bạn được liên kết vào từng worktree, nên các quy tắc “always allow” của bạn vẫn có hiệu lực ở đó, và quy tắc mới được lưu vào tệp của bạn.`,
  `Thành viên chạy Claude sửa tệp theo permission mode bạn đặt (${c("/mode")}, Shift+Tab, ${c("--accept-edits")}), giống bước triển khai của pipeline; với Manual, mỗi lần họ sửa tệp đều phải hỏi bạn. Thành viên chạy Codex theo cài đặt sandbox Codex của bạn. ${link("docs/permissions#chat-settings", "Các lệnh về quyền")}.`,
  "Các worktree bị xóa khi lượt chạy xong hoặc bị hủy; các ref vẫn được giữ.",
])}
${h3("apply", "Ghi kết quả vào thư mục của bạn")}
${ul([
  `Trước tiên, AgentDuo lưu lại thư mục của bạn đúng như hiện tại (${c("refs/agentduo/team/<run id>/backup")}). Sau đó AgentDuo ghi các tệp đã sửa, đã thêm và đã xóa. Không có gì được commit.`,
  "Chỉ kết quả đã qua lần kiểm tra tổng thể gần nhất mới được ghi.",
  "Nếu bạn đã sửa thư mục trong lúc team làm việc, thay đổi của bạn được merge với kết quả. Bản merge sạch là kết quả chưa ai kiểm thử, nên các tester kiểm tra lại toàn bộ trước khi ghi; nếu có xung đột, bạn sẽ được hỏi (<em>Conflicts</em> ở trên).",
  `Ghi xong, chat cho biết có bao nhiêu tệp thay đổi. ${c("git status")} và ${c("git diff")} sẽ hiện các tệp đó.`,
])}
${h3("undo", "Hoàn tác")}
${ul([
  `${c("/team undo")} gỡ kết quả team gần nhất đã ghi vào thư mục này; ${c("/team undo <run id>")} gỡ kết quả của lượt chạy được chỉ định. Các tệp trở về như trước khi kết quả được ghi.`,
  "Lệnh bị từ chối nếu thư mục đã thay đổi kể từ khi kết quả được ghi, kèm tên các tệp đó, nên không có gì của bạn bị mất.",
  `Trong terminal, ${c("duo team undo <run id>")} mở chat với lệnh đó.`,
])}`,
    },
    {
      id: "groups",
      title: "Nhóm",
      html: `${p("Để chia nhỏ một team lớn, hãy gán " + c("group") + " (" + c("frontend") + ", " + c("backend") + "…) cho các thành viên:")}
${ul([
  "PM duy nhất không thuộc nhóm nào là head PM, người duy nhất trao đổi với bạn. Mỗi nhóm có đúng một techlead, ít nhất một worker và một checker, và nhiều nhất một PM riêng. Mọi thành viên khác đều thuộc một nhóm.",
  `Tên thành viên đi theo nhóm: ${c("techlead-frontend")}, ${c("pm-backend")}, ${c("dev-frontend-1")}… Nếu thành viên có ${c("name")}, tên đó được dùng thay thế.`,
  "Sau khi bạn duyệt brief, head PM giao phần việc cho từng nhóm: nhóm xây dựng gì và chịu trách nhiệm cho những tiêu chí nào. Các techlead lập kế hoạch cho phần của mình cùng lúc, mỗi người tạo task cho nhóm của mình. PM của nhóm kiểm tra kế hoạch của nhóm, head PM kiểm tra toàn bộ, và bạn duyệt cả bộ một lần.",
  "Review, quyết định, câu trả lời và xung đột merge của một task do techlead của nhóm đó phụ trách. Người review task được ưu tiên chọn trong cùng nhóm.",
  "Câu hỏi đi lên theo cấp: thành viên → techlead của nhóm → PM của nhóm → head PM → bạn. Khi toàn bộ kết quả thất bại, lỗi được chuyển cho các nhóm chịu trách nhiệm về những tiêu chí không đạt.",
])}
${code(`team:
  members:
    - { role: pm, level: senior, cli: codex }                           # the head PM: pm
    - { role: techlead, level: senior, cli: codex, group: frontend }    # techlead-frontend
    - { role: dev, level: mid, cli: claude, count: 2, group: frontend } # dev-frontend-1, dev-frontend-2
    - { role: qa, level: mid, cli: claude, group: frontend }            # qa-frontend-1
    - { role: pm, level: mid, cli: codex, group: backend }              # pm-backend, the backend's own PM
    - { role: techlead, level: senior, cli: codex, group: backend }     # techlead-backend
    - { role: dev, level: senior, cli: claude, group: backend }         # dev-backend-1
    - { role: qa, level: mid, cli: claude, group: backend }             # qa-backend-1`, { lang: "yaml", label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "rules",
      title: "Quy tắc của team",
      html: `${p("Mỗi team có một tệp " + c("RULES.md") + " ghi lại những gì team đã rút ra. Mọi lượt chạy của team đó đều đọc và bổ sung vào tệp này.")}
${h3("rules-file", "Tệp thuộc về ai")}
${ul([
  `${c("team.id")} là tên của team (mặc định là ${c("default")}). Quy tắc của team nằm ở ${c("<data>/agentduo/team-rules/<folder key>/<team id>/RULES.md")}, trong đó folder key gồm tên thư mục workspace của bạn và mã băm đường dẫn của thư mục đó.`,
  `Tệp này nằm tách biệt với mọi lượt chạy: lượt chạy, các worktree của lượt chạy, ${c("/team undo")} và việc dọn dẹp chúng không bao giờ đụng tới tệp. Hai team khác nhau (khác id hoặc khác thư mục) không bao giờ dùng chung một tệp.`,
  `Lượt chạy giữ nguyên team lúc bắt đầu, kể cả khi bạn đổi ${c("team.id")} trước khi chạy ${c("/resume")}. Nếu không tạo được tệp quy tắc, team không khởi động.`,
])}
${h3("lessons", "Quy tắc được thêm như thế nào")}
${ul([
  "Sự cố là điều team đã phải sửa: review yêu cầu thay đổi, kiểm tra thất bại, kiểm tra toàn bộ kết quả thất bại, kế hoạch bị PM trả lại, thành viên báo có bất đồng hoặc báo kết quả khác với điều bạn yêu cầu, bạn yêu cầu sửa brief, kế hoạch hoặc kết quả, hay khâu lập kế hoạch, một task hoặc toàn bộ kết quả không hội tụ.",
  "Khi team đã xử lý xong sự cố (bản sửa được duyệt, task được merge, bạn đã duyệt), head PM viết một quy tắc ngắn có thể ngăn sự cố đó, hoặc giải thích vì sao không cần; một quy tắc có thể dùng cho nhiều sự cố cùng nguyên nhân. Một lượt của PM xử lý mọi sự cố đã xong tính tới lúc đó: nếu các thành viên đang làm việc, lượt này chờ đến khi họ rảnh, tối đa một phút.",
  "Kết quả chỉ được ghi vào thư mục của bạn sau khi các bài học cần viết cho kết quả đó đã được viết xong.",
  `Quy tắc chỉ được thêm vào cuối tệp, đánh số ${c("R1")}, ${c("R2")}…, mỗi quy tắc kèm nguồn gốc. Không có gì trong tệp bị xóa hay viết lại, và những dòng bạn tự viết được giữ nguyên.`,
  "Mỗi lời gọi tới thành viên đều nhận các quy tắc đúng như trong tệp tại thời điểm đó, kể cả khi session được tiếp tục. Vì vậy quy tắc thêm trong lượt chạy sẽ đến được các lời gọi sau, và các lượt chạy sau. Thành viên nhận id và nội dung của từng quy tắc; nguồn gốc thì để lại trong tệp.",
])}
${h3("exceptions", "Ngoại lệ")}
${ul([
  "Nếu một quy tắc không hợp với công việc của thành viên, thành viên đó xin ngoại lệ, nêu rõ các quy tắc liên quan, lý do và việc sẽ làm thay thế. Phần việc đó phải chờ; phần còn lại vẫn tiếp tục.",
  "PM riêng của nhóm có thể từ chối hoặc chuyển yêu cầu lên trên. Head PM từ chối, hoặc trình yêu cầu cho bạn kèm lý do, phương án thay thế và chính xác phần việc mà ngoại lệ áp dụng. Khi PM không xác định được, PM hỏi bạn trước; câu trả lời của bạn cho câu hỏi đó là thông tin, không phê duyệt điều gì.",
  "Câu hỏi <em>Exception</em> có hai lựa chọn: <em>Approve for this work only</em> và <em>Refuse</em>. Chỉ một trong hai lựa chọn, chọn riêng mà không kèm lời, mới đưa ra quyết định. Lời bạn tự viết, dù có kèm lựa chọn hay không, đều được gửi tới PM, và đề xuất đó được hỏi lại.",
  `Yêu cầu mà bạn hoãn, đóng hoặc để đó không trả lời sẽ được hỏi lại khi lượt chạy tiếp tục (${c("/resume")}), không bao giờ bị coi là đồng ý. ${c("/team status")} cho biết có bao nhiêu yêu cầu đang chờ bạn.`,
  "Ngoại lệ đã duyệt chỉ áp dụng cho đúng phần việc đó, trong đúng lượt chạy đó. Quy tắc vẫn giữ nguyên, và task khác hay lượt chạy sau không được hưởng ngoại lệ này.",
])}
${note(p("Chỉ câu trả lời của bạn cho chính yêu cầu đó mới cấp được ngoại lệ. Không agent, cài đặt hay câu trả lời trước đó nào làm được việc này."))}`,
    },
    {
      id: "config",
      title: "Cấu hình",
      html: `${p("Team được khai báo ở " + c("team:") + " trong cấu hình, xếp lớp như mọi key khác (" + link("docs/configuration#files", "các tệp nằm ở đâu") + "). Ví dụ đầy đủ:")}
${ex("config/team.yaml", { label: ".agentduo/config.yaml" })}
${table({
  caption: "Các key của team",
  head: ["Key", "Mặc định", "Ý nghĩa"],
  rows: [
    [c("id"), c("default"), "Tên team, dùng cho " + c("RULES.md") + " của team: chữ thường, chữ số, " + c("-") + " hoặc " + c("_") + ", tối đa 40 ký tự."],
    [c("levels"), c("junior") + ", " + c("mid") + ", " + c("senior"), "Xếp từ thấp đến cao: junior, mid và senior có sẵn của AgentDuo, rồi tới các cấp bậc bạn tự thêm, theo thứ tự bạn viết. Mỗi cấp bậc có " + c("can_review") + ", cùng " + c("model") + " và " + c("effort") + " cho từng CLI (" + c("claude") + ", " + c("codex") + "). Model bỏ trống hoặc để null thì lấy theo " + c("claude.model") + " hoặc " + c("codex.model") + ", nếu không có thì theo mặc định của CLI; effort bỏ trống thì theo mặc định của CLI. Gộp theo từng cấp bậc."],
    [c("roles"), c("pm") + ", " + c("techlead") + ", " + c("dev") + ", " + c("qa"), "Mỗi vai trò có " + c("kind") + " (" + c("pm") + ", " + c("lead") + ", " + c("worker") + ", " + c("checker") + ") và có thể có " + c("description") + ". Gộp theo từng vai trò."],
    [c("members"), "Team có sẵn của AgentDuo", "Mỗi mục có " + c("role") + ", " + c("level") + " và " + c("cli") + " (" + c("claude") + " hoặc " + c("codex") + "), và có thể có " + c("count") + ", " + c("name") + ", " + c("group") + ", " + c("model") + ", " + c("effort") + " và " + c("args") + ". Đây là danh sách: danh sách trong tệp sau thay thế toàn bộ danh sách trước."],
    [c("max_parallel"), c("3"), "Số lời gọi tới thành viên chạy cùng lúc. Không tính lượt của PM, vì bạn chờ các lượt đó."],
    [c("limits.max_review_rounds"), c("3"), "Số vòng review trong một lần thử của task, trước khi techlead quyết định."],
    [c("limits.max_task_attempts"), c("3"), "Số lần thử của một task (thử lại, giao worker khác, sửa test của task) trước khi hỏi PM; cũng là số vòng sửa toàn bộ kết quả."],
    [c("worktree.setup"), c("[]"), "Các lệnh chạy một lần trong mỗi worktree mới."],
    [c("worktree.link"), c("[]"), "Các thư mục workspace của bạn bỏ qua, được chia sẻ với mọi worktree qua symlink: đường dẫn tương đối, nằm trong workspace."],
  ],
})}
${h3("members", "Thành viên, cấp bậc và vai trò")}
${ul([
  `${c("count")} tạo nhiều thành viên: PM hoặc techlead được đặt tên theo vai trò (và nhóm), các thành viên khác được đánh số theo vai trò, liên tục qua các mục (${c("dev-1")}, ${c("dev-2")}…). ${c("name")} đặt tên cho một thành viên (khi count bằng 1).`,
  `${c("model")} và ${c("effort")} của thành viên được ưu tiên hơn của cấp bậc. ${c("args")} của thành viên được thêm sau các args mà mọi lời gọi tới CLI đó đều nhận (${c("claude.args")}, ${c("codex.args")}).`,
  "Team cần đúng một PM không thuộc nhóm nào, đúng một techlead (mỗi nhóm một), và ít nhất một worker và một checker (cho mỗi nhóm). Tên là các từ viết thường; vai trò và cấp bậc mà thành viên khai báo đều phải tồn tại. Mọi trường hợp khác đều là lỗi cấu hình, và team không khởi động.",
  `${c("team.roles.<role>.description")} mô tả trong một dòng (tối đa 300 ký tự) vai trò đó làm gì. Mọi prompt của team đều liệt kê mô tả này sau các thành viên của vai trò, và khi một vai trò nhận task có mô tả, techlead giao việc theo cả vai trò lẫn cấp bậc. Không có mô tả, techlead chỉ thấy tên vai trò.`,
  `Một lớp cấu hình bỏ vai trò bằng ${c("null")}: ${c("team.roles.qa: null")}. Vai trò được gộp theo từng vai trò, nên nếu không có null, vai trò có sẵn của AgentDuo, hoặc vai trò mà tệp khác khai báo, sẽ xuất hiện lại. Tệp sau có thể định nghĩa lại vai trò đó.`,
])}
${h3("identities", "Các tệp identity")}
${p("Prompt của mỗi thành viên gồm " + c("IDENTITY.md") + " của vai trò, " + c("IDENTITY.md") + " của cấp bậc và " + c("AGENT.md") + " của riêng thành viên đó. Mỗi tệp là một văn bản trọn vẹn, lấy theo thứ tự: tệp của dự án, nếu không có thì của user config (dùng cho mọi dự án), nếu vẫn không có thì của AgentDuo.")}
${table({
  caption: "Các tệp identity",
  head: ["Identity", "Trong dự án", "Trong thư mục user config"],
  rows: [
    ["Vai trò", c(".agentduo/team/roles/<role>/IDENTITY.md"), c("team/roles/<role>/IDENTITY.md")],
    ["Cấp bậc", c(".agentduo/team/levels/<level>/IDENTITY.md"), c("team/levels/<level>/IDENTITY.md")],
    ["Thành viên", c(".agentduo/team/agents/<name>/AGENT.md"), c("team/agents/<name>/AGENT.md")],
  ],
})}
${ul([
  `Thư mục user config là thư mục chứa tệp ${c("config.yaml")} cấp người dùng của bạn, ví dụ ${c("~/.config/agentduo/")}.`,
  "Ban đầu, tệp chứa văn bản của AgentDuo; bạn có thể bổ sung hoặc viết lại. Front matter và comment HTML không được đưa vào prompt.",
  "Vai trò bạn tự thêm mà không có tệp sẽ dùng văn bản theo loại (kind) của nó, kèm một cảnh báo. Cấp bậc bạn tự thêm mà không có tệp thì không có văn bản nào. " + c("AGENT.md") + " của thành viên là tùy chọn.",
])}
${h3("running", "Thay đổi nào áp dụng cho team đang làm việc")}
${ul([
  "Lượt chạy team giữ nguyên cơ cấu lúc bắt đầu: vai trò, thành viên, CLI, cấp bậc và nhóm. Các lượt chạy mới sẽ nhận thay đổi.",
  "Model, effort và args của mỗi thành viên theo cấu hình đang có hiệu lực, bắt đầu từ lời gọi kế tiếp của thành viên đó, trong lượt chạy đang diễn ra hoặc được tiếp tục: thành viên trong lượt chạy có cùng tên, vai trò và CLI sẽ nhận các giá trị mới. Điều này áp dụng cho thay đổi được lưu trong Settings → Team hoặc trong các tệp. Chat cho biết thành viên nào đã thay đổi, và phần nào của cơ cấu được lượt chạy giữ nguyên.",
  "Lượt chạy giữ các văn bản identity lúc bắt đầu: thay đổi các văn bản này sẽ áp dụng cho lượt chạy team kế tiếp.",
  `Xem thêm về thời điểm cài đặt có hiệu lực: ${link("docs/configuration#when-it-applies", "khi nào thay đổi có hiệu lực")}.`,
])}
${p("Các key khác mà team dùng: " + c("limits.max_planning_rounds") + " (4: số bản kế hoạch techlead được viết cho một brief, trước khi khâu lập kế hoạch được chuyển lên PM), ngân sách " + c("limits.max_run_*") + ", " + c("gates") + ", " + c("quality_gates.blocking_severities") + " (những phát hiện review nào chặn task), " + c("limits.max_diff_chars") + " (diff mà người review nhận) và " + c("display.usage_summary") + ". Toàn bộ key: " + link("docs/config-reference", "tham chiếu cấu hình") + ".")}`,
    },
    {
      id: "desktop",
      title: "Settings → Team trong ứng dụng desktop",
      html: `${p("Settings → Team dùng để sửa team (thành viên, vai trò, cấp bậc và số thành viên làm việc cùng lúc) và các văn bản identity. Trang có hai panel đặt cạnh nhau, Team và Roles. Kéo đường chia giữa hai panel để đổi kích thước; <em>Show</em>, với hai nút <em>Team</em> và <em>Roles</em>, dùng để ẩn một trong hai (luôn có một panel hiện). Khi cửa sổ hẹp, hai panel xếp chồng lên nhau, Roles ở trên.")}
${ul([
  "<strong>Roles</strong> liệt kê mọi vai trò kèm loại (PM, Lead, Dev, Test), nhiệm vụ và số thành viên giữ vai trò đó; rê chuột lên một vai trò sẽ làm nổi các thành viên của vai trò đó trong Team. <em>Add a role</em> mở biểu mẫu gồm <em>Name</em>, <em>Kind</em> và <em>What it does</em> (tối đa 300 ký tự). Đã tạo vai trò thì không đổi được tên. Vai trò nào cũng xóa được: nếu vai trò đang có thành viên, trang sẽ hỏi trước rồi xóa luôn các thành viên đó. Vai trò có sẵn của AgentDuo mà bạn xóa sẽ được lưu là " + c("null") + ".",
  "<strong>Team</strong> liệt kê thành viên theo đúng cách team vận hành: <em>Talks with you</em> (head PM), rồi từng nhóm, hoặc <em>The team</em>. Mỗi dòng cho biết loại, tên, vai trò và cấp bậc của thành viên, thành viên chạy bằng gì và có review code của người khác hay không, kèm các nút để xem identity, sửa và xóa thành viên.",
  "<em>Add a member</em> mở biểu mẫu gồm: <em>Role</em> (chọn từ Roles, kèm nhiệm vụ và <em>Edit role</em>), <em>Level</em> (hoặc <em>New level…</em>, với <em>Reviews others' code</em>), <em>CLI</em>, <em>Model</em> và <em>Effort</em> (để trống: theo cấp bậc), <em>Group</em> (<em>No group</em> hoặc <em>New group…</em>), <em>How many</em> và <em>Name</em>, kèm bản xem trước các tên sẽ được tạo. <em>Add to the team</em> đưa thành viên vào danh sách.",
  "Dòng phía trên danh sách hiện <em>Ready</em>, hoặc <em>Not ready yet: /team does not start with this team.</em> kèm những gì còn thiếu, kể cả theo từng nhóm. <em>At most at once</em> đặt giá trị " + c("team.max_parallel") + ".",
  "Khi không tệp nào đặt " + c("team.members") + ", danh sách ban đầu trống và " + c("/team") + " chạy team có sẵn của AgentDuo; <em>Start from agentduo's team</em> đưa team đó vào danh sách để bạn sửa.",
  "<em>Save in</em> chọn <em>This project</em> (" + c(".agentduo/config.yaml") + ") hoặc <em>Every project</em> (user config), còn <em>Save the team</em> ghi " + c("team.members") + ", " + c("team.roles") + ", " + c("team.levels") + " và " + c("team.max_parallel") + ". Team không thể khởi động thì không được lưu. Team của dự án được ưu tiên hơn team dùng cho mọi dự án, nên nếu bạn lưu cho mọi dự án trong khi dự án này có team riêng, trang sẽ hỏi có xóa team của dự án không.",
  "Nút ghi chú trên dòng của thành viên mở văn bản của vai trò, của cấp bậc và của chính thành viên đó để sửa ngay tại chỗ: <em>Where it is saved</em>, <em>Save</em>, <em>Back to the default</em>, <em>Open in editor</em>. <em>Write the default files into this project</em> ghi " + c("IDENTITY.md") + " của AgentDuo cho mọi vai trò và cấp bậc mà team dùng vào " + c(".agentduo/team") + ", ở những chỗ chưa có tệp.",
  c("team.id") + ", " + c("team.limits") + " và " + c("team.worktree") + " không có trên trang này: hãy đặt chúng trong tệp cấu hình. " + c("limits.max_planning_rounds") + " là <em>Team planning rounds</em> trong Configuration → <em>Rounds &amp; limits</em>.",
])}`,
    },
    {
      id: "run-files",
      title: "Nơi lưu lượt chạy team",
      html: `${table({
  caption: "Lượt chạy team lưu gì và lưu ở đâu",
  head: ["Ở đâu", "Nội dung"],
  rows: [
    [c("<runs>/teams/<run id>/"), "Lượt chạy: " + c("state.json") + " (trạng thái, nhờ đó lượt chạy tiếp tục được), " + c("config.json") + " (cấu hình lúc bắt đầu), " + c("identities.json") + " (các văn bản identity lúc bắt đầu), " + c("logs/") + " (mọi lời gọi tới thành viên và output của các cổng kiểm tra) và " + c("attachments/") + " (bản sao các tệp của bạn). Mặc định " + c("<runs>") + " là " + c(".agentduo/runs") + ": " + link("docs/data-diagnostics#runs-dir", "thư mục runs") + "."],
    [c("<data>/agentduo/teams/<run id>/<member>/"), "Worktree của từng thành viên, bị xóa khi lượt chạy xong hoặc bị hủy."],
    [c("<data>/agentduo/team-rules/<folder key>/<team id>/RULES.md"), "Quy tắc của team, được giữ qua các lượt chạy."],
    [c("refs/agentduo/team/<run id>/"), "Các commit của lượt chạy trong repository: bản gốc, nhánh tích hợp, phần việc của từng task, bản sao lưu và kết quả đã ghi."],
  ],
})}`,
    },
  ],
  related: ["docs/research", "docs/pipeline", "docs/questions", "docs/configuration#when-it-applies", "docs/config-reference"],
});
