export default ({ c, link, code, p, ul, table, steps, note, h3 }) => ({
  title: "Autopilot của research",
  description: "Để autopilot trả lời các câu hỏi ở giai đoạn 2 và 3 của research theo quy tắc cố định, chạy các batch trên máy này hoặc trên máy chủ qua SSH, và trả lượt chạy lại cho bạn khi chạm giới hạn.",
  lead: p("Ở giai đoạn 2 và 3, một " + link("docs/research", "lượt chạy research") + " dừng lại chờ bạn khoảng chục lần: thiết lập chạy, các batch, hợp đồng còn tranh chấp, cổng sang bài báo, thiết lập bài báo. Sau khi bạn điền một biểu mẫu ngắn, autopilot trả lời thay bạn ở những điểm dừng đó theo quy tắc cố định, cho tới khi bài báo được viết xong hoặc lượt chạy buộc phải dừng. Autopilot có thể chạy mọi batch trên máy này hoặc trên một máy chủ qua SSH; với máy chủ, AgentDuo tự sao chép code, khởi động các lượt chạy, phát hiện khi chúng kết thúc và lấy đầu ra về."),
  sections: [
    {
      id: "turn-on",
      title: "Bật autopilot",
      html: `${p("Ở cổng sang thí nghiệm (câu hỏi có tiêu đề <em>Next phase</em> sau dossier), hãy chọn các kế hoạch cần kiểm chứng và <em>Autopilot to the paper</em>. Nếu chỉ chọn <em>Autopilot to the paper</em>, autopilot đi tiếp với mọi kế hoạch đã đóng băng. Sau đó là một biểu mẫu gồm bốn câu hỏi; mỗi câu nhận một lựa chọn, lời bạn tự viết, hoặc cả hai.")}
${table({
  caption: "Biểu mẫu của autopilot",
  head: ["Câu hỏi", "Lựa chọn", "Bạn tự viết"],
  rows: [
    ["<em>Where to run</em>", "<em>This machine</em> (cũng chọn mục này khi chính AgentDuo chạy trên máy chủ); <em>A server over SSH</em>", c("host:folder; setup") + ", ví dụ " + c("gpu1:~/runs; conda activate exp") + ". Host là một tên trong cấu hình SSH của bạn hoặc " + c("user@host") + "; thư mục mặc định là " + c("~/agentduo-runs") + "; setup là một dòng lệnh mà mọi lượt chạy đều chạy trước tiên."],
    ["<em>Hours</em>", "<em>12 hours</em>, <em>24 hours</em> hoặc <em>72 hours</em> cho tổng thời gian chạy; khi đó mỗi lượt chạy dừng sau 2, 4 hoặc 12 giờ", "Con số khác, viết bằng tiếng Anh hoặc tiếng Việt: “30 giờ, 3 giờ mỗi lượt chạy, 2 cùng lúc”. Số lượt chạy cùng lúc áp dụng cho máy chủ; trên máy này, " + c("research.limits.max_parallel_runs") + " quyết định."],
    ["<em>Budget</em>", "<em>20M tokens</em>, <em>50M tokens</em> hoặc <em>100M tokens</em>, tính cho mọi agent trên cả hai CLI", "Một số token khác (" + c("80M") + ", " + c("80 triệu") + "), hoặc số đô la (" + c("$40") + "): tính theo chi phí Claude Code báo, vì Codex không báo chi phí."],
    ["<em>Paper</em>", "<em>As the plans suggest</em> (tiếng Anh, lớp article của LaTeX, biên dịch ngay trên máy này nếu đã cài " + c("latexmk") + "); <em>Anonymous, for review</em>", "Ngôn ngữ, độ dài, một template trong thư mục của bạn, một venue."],
  ],
})}
${ul([
  "Nếu AgentDuo không dùng được câu trả lời (host không phải là tên máy, thư mục chứa ký tự ngoài chữ cái, chữ số và " + c(". _ ~ / -") + ", thiếu số giờ, thiếu ngân sách), biểu mẫu sẽ được hỏi lại, với lý do ghi ở đầu.",
  "Ngân sách được tính từ mức lượt chạy đã dùng tại lúc bạn trả lời: giới hạn token hoặc chi phí trở thành phần đã dùng cộng ngân sách trong biểu mẫu; số lời gọi và số phút được cấp thêm một lần mức đã cấu hình (" + c("limits.max_run_agent_calls") + ", " + c("limits.max_run_minutes") + "; mặc định không đặt). Số giờ chạy trở thành số giờ đã dùng tới lúc đó cộng số giờ trong biểu mẫu.",
  "Nếu các lượt chạy diễn ra trên máy chủ, sau biểu mẫu có thêm một câu hỏi: khóa SSH của bạn có đăng nhập được vào máy chủ đó không (" + link("docs/research-autopilot#ssh-key", "bên dưới") + ").",
  "Nếu team có reviewer, còn một câu hỏi nữa về việc ai duyệt kế hoạch sửa bài sau vòng review mô phỏng: <em>I will approve the revision plan</em> (lượt chạy chờ bạn ở bước đó) hoặc <em>Let autopilot approve</em> (autopilot duyệt mọi mục critic đề xuất).",
])}
${p("Từ đó trở đi, mỗi quyết định của autopilot đều được đánh dấu là của autopilot và được báo trong chat bằng một dòng <em>Autopilot: …</em>. " + c("REPORT.md") + " có một phần riêng về autopilot: các thiết lập, cách autopilot kết thúc, và mọi quyết định autopilot đã đưa ra.")}
${h3("on-off", "/research autopilot on và off")}
${ul([
  c("/research autopilot off") + " trả mọi quyết định về cho bạn, vào bất cứ lúc nào. Lượt chạy lại hỏi bạn ở từng bước, kể cả việc mỗi batch chạy ở đâu.",
  c("/research autopilot on") + " giao các quyết định lại cho autopilot mà lượt chạy đã có; khi đó, lượt chạy đang dừng sẽ chạy tiếp. Câu hỏi nào đang chờ bạn lúc đó sẽ được hỏi lại, và autopilot trả lời. Lượt chạy chưa từng có autopilot thì đưa biểu mẫu ra trước.",
  "Không thể bật autopilot ở giai đoạn 1: autopilot bắt đầu từ cổng sang thí nghiệm.",
])}
${h3("mid-run", "Bật giữa giai đoạn 2")}
${p("Thiết lập chạy bạn đã duyệt được viết cho bạn, nên các batch trong đó có thể chạy ở những nơi autopilot không trả lời thay được: trên Colab, trên một cluster, hoặc trên một máy chủ mà bạn tự chạy việc. Khi autopilot điều khiển mà thiết lập đang có hiệu lực không chạy mọi batch tại nơi chạy của autopilot, autopilot sẽ viết phiên bản thiết lập của riêng mình, đặt mọi batch tại nơi chạy và theo số giờ của autopilot, rồi duyệt phiên bản này. Các batch chưa chạy (đang xếp hàng, hoặc đã bàn giao cho bạn nhưng chưa có gì được mang về) được hỏi lại theo thiết lập mới, và autopilot chạy chúng ở nơi đó. Các lượt chạy đã xong hoặc đang chạy vẫn giữ nguyên.")}`,
    },
    {
      id: "answers",
      title: "Autopilot trả lời gì, và điều gì vẫn do bạn quyết",
      html: `${p("Mỗi điểm dừng ở giai đoạn 2 và 3 là một yêu cầu, đi qua cùng con đường với câu trả lời của bạn. Khi autopilot điều khiển, autopilot trả lời yêu cầu ngay theo các quy tắc dưới đây; nhờ vậy, mọi bước kiểm tra mà AgentDuo áp dụng cho một câu trả lời vẫn chạy, và không có thẻ câu hỏi nào hiện ra:")}
${table({
  caption: "Các quy tắc của autopilot",
  head: ["Điểm dừng", "Autopilot trả lời"],
  rows: [
    ["Thiết lập chạy", "Duyệt. Advisor viết thiết lập mà không hỏi bạn; thiết lập này chạy mọi batch tại nơi chọn trong biểu mẫu, không bàn giao batch nào (" + link("docs/research-autopilot#run-setup", "bên dưới") + "), với số giờ và thời gian mỗi lượt chạy theo biểu mẫu."],
    ["Kiểm tra evaluator", "Chạy trên máy này."],
    ["Một batch lượt chạy (xác nhận, lượt chạy mở rộng, đo bổ sung)", "Chạy tại nơi chọn trong biểu mẫu: <em>Run on this machine</em>, hoặc <em>Run on</em> máy chủ."],
    ["Các điểm dừng trong lúc phát triển", "Đạt mục tiêu dev: <em>Confirm</em> phiên bản tốt nhất. Chững lại: <em>Change direction</em> ở lần đầu, <em>Confirm</em> ở lần thứ hai (hoặc dừng ý tưởng nếu không có gì để xác nhận)."],
    ["Một hợp đồng còn tranh chấp", "<em>Until agreed</em>; nếu đã thử cách này rồi thì <em>Leave contested</em>: thí nghiệm kết thúc mà không có kết luận."],
    ["Một thí nghiệm dừng ở giới hạn vòng sửa", "<em>Until agreed</em>; nếu đã thử cách này rồi thì <em>Leave without a verdict</em>."],
    ["Cổng sang bài báo", "Mọi thí nghiệm đã có kết luận."],
    ["Thiết lập bài báo", "Duyệt."],
    ["Kế hoạch sửa bài sau vòng review mô phỏng", "<em>Approve all</em>, chỉ khi bạn cho phép."],
    ["Câu hỏi riêng của advisor", "Không câu nào được đặt ra: advisor được dặn tự quyết những điều nó không thể biết theo cách một nhà nghiên cứu cẩn thận sẽ làm, và nói rõ những gì mình đã tự quyết."],
  ],
})}
${p("Autopilot <strong>không bao giờ</strong> chấp thuận một sai lệch (deviation), nâng giới hạn hay xóa tệp. Những việc sau vẫn do bạn quyết:")}
${ul([
  "cổng sang thí nghiệm (nơi bạn bật autopilot), biểu mẫu, và câu hỏi về khóa SSH;",
  "sửa phần xác nhận của một thí nghiệm sau khi đã xem kết quả test, và ở giai đoạn 3, sửa code của một thí nghiệm sau khi đã xem kết quả test: cả hai đều là sai lệch;",
  "kế hoạch sửa bài, trừ khi bạn cho phép autopilot duyệt;",
  "đầu ra của batch mà bạn tự mang đi chạy ở nơi khác;",
  "mọi thứ, khi autopilot đang chờ máy chủ hoặc sau khi đã trả lượt chạy lại cho bạn.",
])}`,
    },
    {
      id: "held",
      title: "Khi autopilot trả lượt chạy lại cho bạn",
      html: `${p("Job thất bại hai lần sẽ được chạy lại sau 5 phút, rồi sau 15 phút, rồi sau 45 phút. Sau ba lần đó, và ngay lập tức với các trường hợp khác ở bảng dưới, autopilot chuyển sang trạng thái tạm giữ (<em>held</em>): autopilot nêu lý do trong dòng thông báo của mình, và mọi quyết định lại thuộc về bạn cho tới khi bạn cho autopilot chạy tiếp. Trong mọi trường hợp trừ trường hợp cuối cùng, lượt chạy cũng dừng.")}
${table({
  caption: "Lý do autopilot trả lượt chạy lại cho bạn",
  head: ["Lý do", "Cách tiếp tục"],
  rows: [
    ["Một job vẫn thất bại sau ba lần thử lại", c("/resume") + " chạy lại job đó"],
    ["Chạm một giới hạn: token, chi phí, số lời gọi agent, số phút, hoặc số giờ chạy", c("/resume") + " nâng giới hạn đó: giới hạn token, chi phí, lời gọi hoặc phút được cộng thêm mức " + c("limits.max_run_*") + " đã cấu hình (nếu chưa cấu hình thì giới hạn đó được gỡ bỏ); số giờ chạy được cộng thêm chừng ấy giờ nữa"],
    ["Esc", c("/resume")],
    ["Không kết nối được tới máy chủ trong 30 phút (các lượt chạy trên đó vẫn tiếp tục)", c("/resume") + " kiểm tra lại các lượt chạy đó"],
    ["Không cài được môi trường của một thí nghiệm trong 3 batch liên tiếp (có thể cần một việc chỉ bạn làm được trên máy đó, chẳng hạn một gói chỉ cài được bằng " + c("sudo") + ")", "Batch tiếp theo của thí nghiệm đó sẽ hỏi bạn; " + c("/resume") + " cho thêm 3 lần thử"],
  ],
})}
${p(c("/resume") + " gỡ trạng thái tạm giữ và autopilot điều khiển trở lại. " + c("/research autopilot on") + " cũng gỡ trạng thái này nhưng không nâng giới hạn nào.")}
${h3("unattended", "Để autopilot tự chạy")}
${ul([
  "Đóng ứng dụng hoặc terminal không làm autopilot bị tạm giữ: cuộc trò chuyện có lượt chạy do autopilot điều khiển sẽ tự chạy tiếp khi được mở lại, ở bất kỳ giao diện nào. Khi tự chạy tiếp như vậy, autopilot không nâng giới hạn nào. Còn lượt chạy đang bị tạm giữ, hoặc đã dừng bằng Esc, thì chờ " + c("/resume") + ".",
  "Trong lúc lượt chạy như vậy đang chạy, ứng dụng desktop giữ cho máy tính không chuyển sang chế độ ngủ (màn hình thì vẫn có thể tắt). Khi ứng dụng chạy nền, một thông báo sẽ cho bạn biết lúc lượt chạy hoàn tất hoặc lý do lượt chạy dừng, trừ khi chính bạn dừng nó.",
])}`,
    },
    {
      id: "server",
      title: "Chạy batch trên máy chủ qua SSH",
      html: `${p("Trên máy chủ, AgentDuo chỉ đăng nhập bằng khóa SSH của bạn: AgentDuo chạy " + c("ssh") + " với " + c("BatchMode=yes") + ", nên không bao giờ gõ hay hỏi mật khẩu. Máy chủ phải chạy Linux hoặc một hệ Unix khác (AgentDuo chạy " + c("sh") + " trên đó) và có sẵn " + c("timeout") + " cùng " + c("rsync") + " (thay bằng " + c("tar") + " khi AgentDuo chạy trên Windows).")}
${note(p("AgentDuo không bao giờ tạo khóa, không bao giờ thay đổi gì trong " + c("~/.ssh") + ", và không bao giờ trả lời thay bạn các câu hỏi của chính SSH. Bạn tự thiết lập khóa một lần; AgentDuo chỉ kiểm tra xem khóa có dùng được không."), "warning")}
${h3("ssh-key", "Câu hỏi về khóa SSH")}
${p("Ngay sau một biểu mẫu có nêu máy chủ, một câu hỏi có tiêu đề <em>SSH key</em> hỏi bạn: lệnh " + c("ssh <host>") + " có đăng nhập được từ máy này mà không cần mật khẩu không. Câu hỏi này luôn do bạn trả lời: autopilot không bao giờ trả lời thay, và cho tới khi AgentDuo đăng nhập được, autopilot không quyết định gì và không có gì chạy trên máy chủ.")}
${table({
  caption: "Các câu trả lời cho câu hỏi về khóa SSH",
  head: ["Câu trả lời", "Kết quả"],
  rows: [
    ["<em>Yes, it's set up</em>", "AgentDuo kiểm tra máy chủ ngay; nếu kiểm tra đạt, autopilot tiếp tục."],
    ["<em>Not yet, show me how</em>", "Hướng dẫn bên dưới hiện ra trong chat, sau đó câu hỏi được hỏi lại với ba lựa chọn."],
    ["<em>Done, check it</em>", "Sau phần hướng dẫn: AgentDuo kiểm tra máy chủ ngay."],
    ["<em>Run on this machine instead</em>", "Autopilot tiếp tục, chạy mọi batch trên máy này."],
    ["<em>Turn the autopilot off</em>", "Lượt chạy lại hỏi bạn ở từng bước."],
  ],
})}
${p("Trong câu trả lời đó, bạn có thể tự viết một máy chủ khác (" + c("host:folder; setup") + "); máy chủ này sẽ được kiểm tra thay cho máy chủ ban đầu. " + c("/research autopilot off") + " đóng câu hỏi, và " + c("on") + " hỏi lại câu đó.")}
${h3("check", "Bước kiểm tra")}
${p("AgentDuo kiểm tra xem máy này có công cụ sao chép (" + c("rsync") + ", hoặc " + c("tar") + " trên Windows) hay không, đăng nhập vào máy chủ bằng khóa của bạn, tìm " + c("timeout") + " và công cụ sao chép trên máy chủ, rồi tạo thư mục. Bạn có thể tự chạy bước kiểm tra tương tự:")}
${code('ssh -o BatchMode=yes gpu1 "command -v rsync timeout"', { lang: "sh", label: "Terminal" })}
${p("Nếu lệnh in ra hai đường dẫn và không hỏi gì thì khóa đã hoạt động.")}
${h3("guide", "Hướng dẫn")}
${p("Hướng dẫn được viết riêng cho hệ điều hành mà AgentDuo đang chạy, và mọi lệnh đều điền sẵn host của bạn. Bỏ qua những bước bạn đã làm:")}
${steps([
  ["Tìm khóa bạn đã có", p(c("ls ~/.ssh/*.pub") + " (trên Windows: " + c("ssh -V") + " và " + c("Get-ChildItem $env:USERPROFILE\\.ssh\\*.pub") + " trong PowerShell, kèm cách thêm OpenSSH Client nếu máy chưa có).")],
  ["Tạo khóa", p(c('ssh-keygen -t ed25519 -C "agentduo"') + ", giữ nguyên tệp mà lệnh đề xuất. Passphrase bảo vệ khóa nếu máy bị mất; bước 4 giúp máy ghi nhớ passphrase.")],
  ["Đưa khóa lên máy chủ", p(c("ssh-copy-id -i ~/.ssh/id_ed25519.pub <host>") + "; trên Windows (không có " + c("ssh-copy-id") + ") thì dùng một dòng PowerShell thêm khóa vào " + c("~/.ssh/authorized_keys") + " trên máy chủ. Lệnh này hỏi mật khẩu của bạn trên máy chủ lần cuối, và lần đăng nhập đầu tiên sẽ hỏi có tin host key của máy chủ không: trả lời yes.")],
  ["Cho máy ghi nhớ passphrase", p("macOS: " + c("ssh-add --apple-use-keychain") + " và " + c("UseKeychain yes") + " trong " + c("~/.ssh/config") + ". Windows: đặt dịch vụ " + c("ssh-agent") + " tự khởi động, rồi chạy " + c("ssh-add") + ". Linux: dùng agent của môi trường desktop, hoặc chạy " + c('eval "$(ssh-agent -s)"') + " và " + c("ssh-add") + " trong shell mà bạn dùng để khởi động AgentDuo.")],
  ["Đặt tên ngắn cho máy chủ (tùy chọn)", p("Một mục " + c("Host") + " trong cấu hình SSH của bạn, với " + c("HostName") + ", " + c("User") + ", " + c("Port") + " và " + c("IdentityFile") + ".")],
  ["Kiểm tra theo đúng cách AgentDuo sẽ làm", p("Lệnh ở trên, kèm ý nghĩa của từng kết quả và cách cài những gì máy chủ còn thiếu (" + c("sudo apt install rsync coreutils") + ", " + c("sudo dnf install rsync coreutils") + ", hoặc nhờ quản trị viên của máy chủ).")],
])}
${h3("failed-check", "Khi bước kiểm tra thất bại")}
${p("Lượt chạy không dừng. AgentDuo hiện lại hướng dẫn, kèm kết quả nhận được và bước nhiều khả năng sẽ khắc phục được lỗi, rồi hỏi lại câu hỏi về khóa SSH:")}
${table({
  caption: "Kiểm tra thất bại nghĩa là gì",
  head: ["Kết quả nhận được", "Hướng khắc phục"],
  rows: [
    [c("Permission denied"), "Khóa chưa có trên máy chủ (bước 3), hoặc passphrase của khóa chưa được ghi nhớ (bước 4)."],
    [c("Host key verification failed"), "Máy này chưa biết host key của máy chủ, hoặc host key đã thay đổi: đăng nhập một lần bằng " + c("ssh <host>") + ", kiểm tra host key, rồi trả lời yes."],
    [c("Could not resolve hostname"), "Máy này không nhận ra tên đó: viết " + c("user@address") + " trong câu trả lời, hoặc đặt cho máy chủ một mục " + c("Host") + " (bước 5)."],
    [c("Connection timed out") + ", " + c("refused"), "Máy chủ không phản hồi tại đó: xem lại địa chỉ, VPN, hoặc cổng của máy chủ (bước 5)."],
    ["Máy chủ thiếu một chương trình", "Cài " + c("rsync") + " (hoặc " + c("tar") + ") và " + c("timeout") + " trên máy chủ (bước 6)."],
    ["Máy này thiếu một chương trình", "Cài " + c("rsync") + " trên máy này (macOS đã có sẵn; Windows dùng " + c("ssh") + " và " + c("tar") + " có sẵn của Windows)."],
    ["Không tạo được thư mục", "Chọn một thư mục bạn có quyền ghi: viết " + c("host:folder") + " trong câu trả lời."],
  ],
})}`,
    },
    {
      id: "transfers",
      title: "Sao chép và chạy trên máy chủ",
      html: `${ul([
  "AgentDuo sao chép thư mục experiments vào " + c("<folder>/<run id>/") + " trên máy chủ, bỏ qua thư mục " + c("runs/") + " của từng thí nghiệm, mọi " + c(".git") + " và mọi " + c(".venv") + " (môi trường được tạo trên chính máy sẽ chạy nó).",
  "Từ macOS và Linux, AgentDuo sao chép bằng " + c("rsync -az") + " qua " + c("ssh") + ". Từ Windows, AgentDuo dùng " + c("tar") + " có sẵn của Windows qua " + c("ssh") + ", vì " + c("rsync") + " sẽ hiểu " + c("C:\\") + " là một host; khi đó máy chủ cần " + c("tar") + " thay vì " + c("rsync") + ".",
  "Mỗi lượt chạy khởi động ở chế độ tách rời (detached), bên trong một wrapper nhỏ của AgentDuo, trong thư mục riêng: " + c("cmd.sh") + " chứa dòng setup của bạn, một lệnh " + c("cd") + " vào thư mục của lệnh chạy, và lệnh đã duyệt, giữ đúng như lúc được duyệt; " + c("run.sh") + " chạy tệp đó qua " + c("timeout") + ", ghi " + c("stdout.log") + " và " + c("stderr.log") + ", rồi ghi " + c("exit.json") + " khi kết thúc. Mọi thứ được gửi dưới dạng script qua đầu vào chuẩn của " + c("ssh") + ", nên không có gì đi qua shell trên máy của bạn.",
  "Mỗi phút, AgentDuo dùng một lời gọi " + c("ssh") + " để xem tình trạng mọi lượt chạy đang chạy: vẫn đang chạy, đã kết thúc (kèm " + c("exit.json") + "), hay đã mất.",
  "Nếu không kết nối được tới máy chủ, AgentDuo báo một lần và thử lại mỗi phút; sau 30 phút, lượt chạy research dừng, còn các lượt chạy trên máy chủ vẫn tiếp tục. " + c("/resume") + " kiểm tra lại các lượt chạy đó.",
  c("/research abort") + " cũng dừng các lượt chạy trên máy chủ: mỗi wrapper kết thúc lệnh của mình và ghi lại thông tin kết thúc.",
])}
${p("Autopilot không điều khiển Slurm, Colab hay máy chủ đăng nhập bằng mật khẩu. Với những trường hợp đó, hãy để autopilot tắt trong giai đoạn 2 và tự bàn giao các batch (" + link("docs/research-experiments", "Thí nghiệm") + ").")}`,
    },
    {
      id: "results",
      title: "Kết quả được chấm trên máy của bạn",
      html: `${p("Thư mục của mỗi lượt chạy đã kết thúc được chuyển về máy này (bằng " + c("rsync") + ", hoặc " + c("tar") + " qua " + c("ssh") + " trên Windows) và được chấm điểm tại đây bằng evaluator đã đóng băng của thí nghiệm, giống như một lượt chạy trên máy này. Bạn không bao giờ phải tự sao chép tệp hay báo rằng lượt chạy đã kết thúc. Sau đó, kết luận được tính theo quy tắc của hợp đồng như với mọi lượt chạy khác: autopilot quyết định công việc tiếp tục ra sao, nhưng không bao giờ quyết định điều gì được tính là kết quả.")}`,
    },
    {
      id: "run-setup",
      title: "Thiết lập chạy và việc bàn giao",
      html: `${p("Thiết lập chạy cho biết batch của từng thí nghiệm chạy ở đâu (máy này, nơi khác, hoặc máy chủ), phần cứng, môi trường, dữ liệu, thời gian cho phép của một lượt chạy và tổng số giờ chạy. Mục <strong>bàn giao</strong> (" + c("handover") + ") áp dụng cho các batch bạn tự chạy ở nơi khác: <em>each</em> bàn giao từng batch riêng lẻ; <em>together</em> bàn giao cùng lúc batch của nhiều thí nghiệm, với một runbook và một yêu cầu gửi lại đầu ra. Mỗi lần bàn giao, AgentDuo ghi " + c("experiments/RUNBOOK.md") + " và " + c("run_all.sh") + " để bạn chạy các batch đó.")}
${p("Khi autopilot điều khiển, không có batch nào được bàn giao: thiết lập mà autopilot duyệt chạy mọi batch tại nơi chọn trong biểu mẫu, đặt bàn giao là <em>each</em>, và lấy số giờ cùng thời gian mỗi lượt chạy từ biểu mẫu. Nếu thiết lập của advisor khác đi, AgentDuo viết phiên bản thiết lập riêng cho autopilot và duyệt phiên bản đó. Cách thiết lập chạy hoạt động khi không có autopilot được mô tả ở trang " + link("docs/research-experiments", "Thí nghiệm") + ".")}`,
    },
  ],
  related: ["docs/research", "docs/research-experiments", "docs/research-paper", "docs/config-reference#limits"],
});
