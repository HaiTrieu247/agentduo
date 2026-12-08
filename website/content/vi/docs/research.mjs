export default ({ c, link, code, ex, p, ul, table, steps, note, h3 }) => ({
  title: "Chế độ research",
  description: "Chế độ research giao câu hỏi cho một team mà bạn trao đổi qua advisor: khảo sát đã kiểm chứng, khoảng trống, ý tưởng đã xếp hạng và kế hoạch đã đóng băng trong một dossier, rồi thí nghiệm và bài báo nếu bạn đi tiếp.",
  lead: p(c("/research <question>") + " giao một câu hỏi nghiên cứu cho một team agent; từ đó trở đi, bạn chỉ trao đổi với advisor của team. Giai đoạn 1 khảo sát tài liệu, xác định các khoảng trống nghiên cứu, xếp hạng ý tưởng và lập kế hoạch cho những ý tưởng bạn chọn. Giai đoạn này kết thúc bằng một dossier trong thư mục của bạn; trong dossier, mọi nhận định đều trỏ tới một nguồn do chính AgentDuo tra cứu. Hai giai đoạn tiếp theo chỉ diễn ra khi bạn yêu cầu: làm thí nghiệm trên các kế hoạch đã đóng băng, và viết một bài báo về kết quả thí nghiệm."),
  sections: [
    {
      id: "when",
      title: "Khi nào nên dùng",
      html: `${p("Hãy dùng chế độ này trước khi bắt tay xây dựng bất cứ thứ gì: khi bạn muốn biết về một câu hỏi thì người ta đã biết những gì, còn những khoảng trống nào bỏ ngỏ, ý tưởng nào đủ mới để thử và nên kiểm chứng chúng ra sao. Nếu giao hết những việc đó cho một agent trong một lượt, agent thường bịa nguồn, coi ý tưởng đã có là mới và tự chấm bài của chính mình. Chế độ research chia việc cho nhiều thành viên, tự kiểm tra mọi tham chiếu tới nguồn, và để một thành viên chạy trên CLI khác với tác giả đánh giá từng phần việc.")}
${ul([
  "Chế độ này chạy ở mọi nơi chat chạy được, trong bất kỳ thư mục nào, kể cả thư mục không có repository Git. Các thành viên trả về câu trả lời có cấu trúc, còn mọi tệp đều do AgentDuo ghi; ở giai đoạn 1, thành viên được dặn không ghi gì vào thư mục của bạn.",
  "“Không tìm được hướng nào đáng làm” cũng là một kết quả. Lượt chạy có thể kết thúc mà không có ý tưởng nào được lập kế hoạch; khi đó dossier vẫn có bản khảo sát, các khoảng trống và các ý tưởng bị loại, kèm lý do loại từng ý tưởng.",
  `Chế độ này trả lời câu hỏi, không sửa code của bạn. Muốn xây dựng một thứ gì đó, hãy dùng ${link("docs/pipeline", "pipeline")} hoặc ${link("docs/team", "chế độ team")}.`,
])}`,
    },
    {
      id: "start",
      title: "Bắt đầu một lượt chạy",
      html: `${table({
  caption: "Các cách bắt đầu một lượt chạy research",
  head: ["Ở đâu", "Cách làm"],
  rows: [
    ["Chat (mọi giao diện)", c("/research <question>") + ", hoặc chọn <em>Research</em> trong menu người nhận của ứng dụng desktop và VS Code, rồi nhập câu hỏi"],
    ["Terminal", c('duo research "<question>"') + " mở chat và gửi sẵn " + c("/research <question>")],
  ],
})}
${ul([
  "Trước khi bắt đầu, AgentDuo kiểm tra cấu hình của team (đúng một advisor và một PI, ít nhất một scout và một critic) và kiểm tra xem các CLI mà thành viên dùng đã được cài đặt chưa.",
  "Lượt chạy có một id, ví dụ " + c("20261120-093000-llm-judges-and-position-bias") + ", và thuộc về cuộc trò chuyện đã khởi động nó. Mỗi cuộc trò chuyện chỉ có một lượt chạy team hoặc research tại một thời điểm.",
  "Tệp bạn đính kèm vào câu hỏi, hoặc vào tin nhắn gửi advisor sau đó, được sao chép vào lượt chạy, và mọi thành viên đều nhận được các tệp này.",
  "Khi lượt chạy còn mở, tin nhắn thông thường của bạn được gửi tới advisor. Advisor trả lời các tin nhắn đó; chỉ khi bạn đưa ra một câu hỏi nghiên cứu mới thì brief mới thay đổi.",
])}
${table({
  caption: "Các lệnh cho lượt chạy research",
  head: ["Lệnh", "Tác dụng"],
  rows: [
    [c("/research <question>"), "Bắt đầu một lượt chạy với câu hỏi này."],
    [c("/research status"), "Tình trạng của lượt chạy: đang ở giai đoạn nào, việc gì đang chờ bạn, các chủ đề, bao nhiêu nguồn đã được xác minh và bao nhiêu nhận định có căn cứ, các khoảng trống, ý tưởng và kế hoạch, dossier nằm ở đâu, và các thí nghiệm cùng bài báo khi đã có."],
    [c("/research abort"), "Kết thúc hẳn lượt chạy. Những lượt chạy thí nghiệm còn đang chạy cũng bị dừng."],
    [c("/research continue [run]"), "Tiếp tục lượt chạy research gần nhất của cuộc trò chuyện này (hoặc lượt chạy được chỉ định), kể cả lượt đã kết thúc: xem " + link("docs/research#continue-undo", "bên dưới") + "."],
    [c("/research undo [run]"), "Gỡ dossier khỏi thư mục của bạn, với điều kiện chưa tệp nào trong dossier bị thay đổi."],
    [c("/research autopilot on|off"), "Giao các quyết định ở giai đoạn 2 và 3 cho " + link("docs/research-autopilot", "autopilot") + ", hoặc trả lại cho bạn."],
    [c("/resume"), "Tiếp tục lượt chạy research đang dừng hoặc đang chờ bạn trong cuộc trò chuyện này, và nâng giới hạn ngân sách mà lượt chạy đã chạm tới. " + c("/resume <message>") + " kèm theo một lời nhắn cho advisor; " + c("/resume <run id>") + " chỉ định lượt chạy."],
    ["Esc", "Dừng các lời gọi tới thành viên. Lượt chạy dừng lại nhưng chưa kết thúc: dùng " + c("/resume") + " để chạy tiếp."],
  ],
})}`,
    },
    {
      id: "members",
      title: "Advisor và team",
      html: `${p("Bạn chỉ trao đổi với <strong>advisor</strong>. Advisor hỏi bạn những gì cần biết, giới thiệu các ý tưởng để bạn chọn và tóm tắt những gì team tìm được. Mỗi khi cần chờ bạn, chat hiện một thẻ câu hỏi: xin bạn duyệt, mời bạn chọn, hoặc câu hỏi riêng của advisor. Các thành viên khác không bao giờ hỏi bạn điều gì.")}
${table({
  caption: "Các vai trò trong research",
  head: ["Vai trò", "Làm gì", "Team mặc định"],
  rows: [
    [c("advisor"), "Trao đổi với bạn: brief, các ý tưởng để chọn, bản tóm tắt dossier, các cột mốc, câu trả lời cuối cùng. Có đúng một.", "một, trên Codex"],
    [c("pi"), "Chia việc khảo sát thành các chủ đề, viết bản tổng hợp các khoảng trống nghiên cứu và các kế hoạch. Ở giai đoạn 2, PI viết hợp đồng cho từng thí nghiệm; ở giai đoạn 3, PI viết bài báo. Có đúng một.", "một, trên Claude Code"],
    [c("scout"), "Khảo sát một chủ đề bằng tìm kiếm web, và đề xuất ý tưởng từ các khoảng trống còn bỏ ngỏ. Ít nhất một.", "mỗi CLI một"],
    [c("critic"), "Đối chiếu nhận định với nguồn, tìm cách đóng từng khoảng trống, kiểm tra độ mới của ý tưởng, xếp hạng ý tưởng và phê bình các kế hoạch; về sau là cả hợp đồng, các lượt chạy và bài báo. Ít nhất một.", "mỗi CLI một"],
    [c("engineer"), "Viết và sửa code thí nghiệm (giai đoạn 2). Nếu team không có engineer, scout sẽ viết code.", "mỗi CLI một"],
    [c("reviewer"), "Đọc bài báo đã hoàn thành như một reviewer bên ngoài của hội nghị, không được cho biết gì về lượt chạy (giai đoạn 3). Nếu team không có reviewer, bài báo không qua vòng review mô phỏng.", "mỗi CLI một"],
  ],
})}
${ul([
  "Người đánh giá một phần việc chạy trên CLI khác với tác giả. Nếu team không còn critic rảnh trên CLI còn lại, một critic cùng CLI với tác giả sẽ đảm nhận; AgentDuo đưa ra cảnh báo, và dossier ghi rõ mục đó được đánh giá trên CLI của tác giả.",
  `Mỗi lời gọi tới một thành viên là một <strong>job</strong>, hiện thành một dòng trong chat. Mở job ra, bạn sẽ thấy: ai chạy, trên CLI và model nào; job đang chạy, đang thử lại, đã xong, thất bại hay đã dừng; chạy từ lúc nào và lần cuối có đầu ra là khi nào; các lần thử; các lượt tìm kiếm, trang và tệp; số token và chi phí; và một dòng AgentDuo ghi về kết quả của job. Thẻ research hiển thị giai đoạn hiện tại và ai đang làm việc; bấm vào tên nào thì mở job của thành viên đó. Trong terminal, ${c("duo")} in một dòng khi mỗi job bắt đầu và khi job kết thúc.`,
])}`,
    },
    {
      id: "phases",
      title: "Ba giai đoạn và các cổng giữa chúng",
      html: `${steps([
  ["Giai đoạn 1: câu hỏi", p("Brief, khảo sát, khoảng trống, ý tưởng, kế hoạch và dossier. Trang này mô tả giai đoạn 1.")],
  ["Giai đoạn 2: thí nghiệm", p("Thí nghiệm trên những kế hoạch đã đóng băng do bạn chọn. " + link("docs/research-experiments", "Thí nghiệm") + ".")],
  ["Giai đoạn 3: bài báo", p("Một bài báo về những kết quả bạn chọn, kèm một vòng review mô phỏng (như ở hội nghị). " + link("docs/research-paper", "Bài báo và review") + ".")],
])}
${p("Lượt chạy chỉ chuyển sang giai đoạn tiếp theo qua một cổng: một câu hỏi có tiêu đề <em>Next phase</em>. Cổng sau dossier liệt kê các kế hoạch đã đóng băng (chọn tùy ý), <em>Autopilot to the paper</em> và <em>Stop here</em>; cổng sau thí nghiệm liệt kê các thí nghiệm đã có kết luận và <em>Stop here</em>. <em>Stop here</em> kết thúc lượt chạy và giữ lại mọi thứ; sau này, " + c("/research continue") + " sẽ hỏi lại cổng đó. Chỉ kế hoạch đã đóng băng mới được chuyển sang thí nghiệm: nếu lượt chạy không đóng băng được kế hoạch nào thì lượt chạy kết thúc ở dossier, và câu trả lời cuối cùng sẽ nói rõ điều này.")}
${h3("milestones", "Các cột mốc")}
${p("Khi lượt chạy tới một cột mốc, advisor báo cho bạn bằng một tin nhắn riêng. Cột mốc có thể là: một batch lượt chạy được bàn giao để bạn chạy ở nơi khác, một lần dừng trong lúc phát triển một thí nghiệm, lúc các thí nghiệm kết thúc, lúc bài báo hoàn tất, hoặc lúc kết quả review mô phỏng gửi về. Tin nhắn mở đầu bằng lời của advisor, viết bằng ngôn ngữ của bạn; bên dưới là các dữ kiện và liên kết của AgentDuo. Bước tiếp theo (câu hỏi kế tiếp, cổng, hoặc việc kết thúc lượt chạy) chỉ đến sau tin nhắn đó. Nếu lượt trả lời của advisor thất bại, AgentDuo tự báo bằng lời của mình và lượt chạy vẫn tiếp tục.")}`,
    },
    {
      id: "brief",
      title: "Brief và các chủ đề",
      html: `${p("Advisor đặt câu hỏi cho bạn, mỗi lần vài câu, cho tới khi đã rõ câu hỏi nghiên cứu, phạm vi, thế nào được tính là bằng chứng và cách chọn giữa các ý tưởng. Sau đó advisor viết một <strong>brief</strong> gồm:")}
${ul([
  "câu hỏi, những gì nằm trong phạm vi và những gì nằm ngoài;",
  "seed: các nguồn bạn nêu tên hoặc đính kèm, và có chỉ khảo sát các nguồn này hay không (nếu chỉ khảo sát chúng thì không cần tìm kiếm web);",
  "thế nào được tính là bằng chứng, tiêu chí để chọn giữa các ý tưởng, và một mốc ngày: công trình ra đời sau mốc này không được coi là công trình đi trước;",
  "nếu nghiên cứu sẽ kiểm chứng một điều gì đó: đóng góp mà bạn nhắm tới và các phép so sánh cần có để trả lời (" + c("Q1") + ", " + c("Q2") + "…). Thí nghiệm và bài báo đều phải bám theo những điều này.",
])}
${p("Một câu hỏi có tiêu đề <em>Brief</em> mời bạn chọn <em>Approve</em>, hoặc chọn <em>Ask for changes</em> rồi tự viết điều cần sửa. Khi bạn duyệt, PI chia câu hỏi thành các chủ đề (tối đa " + c("research.limits.max_topics") + ", mặc định 5), mỗi chủ đề có câu hỏi riêng và một scout phụ trách. Nếu sau đó bạn hỏi advisor một câu hỏi nghiên cứu mới, advisor sẽ viết brief mới để bạn duyệt và việc khảo sát bắt đầu lại; các nguồn đã xác minh vẫn giữ trạng thái đã xác minh.")}`,
    },
    {
      id: "survey",
      title: "Khảo sát và tìm kiếm web",
      html: `${p("Các scout khảo sát chủ đề của mình song song (" + c("research.max_parallel") + " lời gọi thành viên cùng lúc). Mỗi bản khảo sát trả về các nguồn, các nhận định và một bản tóm tắt ngắn. Bản khảo sát chỉ được tính khi lượt làm việc của scout cho thấy có tìm kiếm:")}
${ul([
  c("WebSearch") + " hoặc " + c("WebFetch") + " của Claude Code, tìm kiếm web của Codex, hoặc một công cụ khác do scout nêu tên (ví dụ một MCP server tra cứu tài liệu khoa học), với điều kiện lời gọi công cụ đó thành công;",
  "bản khảo sát viết mà không tìm kiếm sẽ không được dùng; scout đó bị đánh dấu là không tìm kiếm được, và chủ đề của scout được giao cho scout khác;",
  "khi không scout nào tìm kiếm được, advisor cho bạn biết đã thấy gì ở từng CLI, và lượt chạy chờ. " + c("/resume") + " để thử lại;",
  "nếu brief đã nêu seed và yêu cầu chỉ khảo sát các seed đó thì không cần tìm kiếm.",
])}
${note(p("Thành viên có tìm kiếm được hay không là do cấu hình riêng của CLI mà thành viên đó dùng; AgentDuo không cấp thêm quyền nào. Nếu các scout không tìm kiếm được, hãy cho phép tìm kiếm web và tải trang trong cài đặt của Claude Code hoặc Codex, hoặc nêu sẵn các nguồn cần khảo sát trong brief. " + link("docs/permissions", "Quyền") + "."))}`,
    },
    {
      id: "ledgers",
      title: "Sổ nguồn và sổ nhận định",
      html: `${p("Mọi thứ team tìm được đều được ghi vào hai cuốn sổ. Trong câu trả lời, agent tự đặt khóa riêng (" + c("s1") + ", " + c("c1") + "); AgentDuo gán cho mỗi mục một id riêng và viết lại các tham chiếu, nên các prompt về sau và dossier đều dùng id của sổ.")}
${table({
  caption: "Hai cuốn sổ",
  head: ["Sổ", "Id", "Nội dung"],
  rows: [
    ["Nguồn", c("S1") + ", " + c("S2") + "…", "Mỗi công trình được trích dẫn: định danh (id arXiv, DOI hoặc URL), thông tin agent đưa ra (tiêu đề, tác giả, năm) và kết quả AgentDuo tra cứu. Hai thành viên cùng nêu một công trình thì sổ chỉ có một nguồn."],
    ["Nhận định", c("C1") + ", " + c("C2") + "…", "Mỗi nhận định: được thuật lại từ nguồn (kèm đoạn trích nếu agent có đưa ra) hoặc được suy ra từ các nhận định khác; ai viết và viết ở đâu (" + c("survey:T2") + ", " + c("gap:G3") + "…); kết quả các bước kiểm tra mô tả bên dưới."],
  ],
})}
${p("Trong văn bản, mỗi nhận định đi kèm các dấu tham chiếu: " + c("[C12]") + ", " + c("[S3]") + ". Nếu một dấu không trỏ tới mục nào trong sổ, AgentDuo từ chối câu trả lời đó; dossier sau khi dựng xong cũng được kiểm tra theo cách này. Mỗi nhận định được kiểm tra hai lần, theo thứ tự sau:")}
${steps([
  ["AgentDuo tự kiểm tra", p("Nhận định thuật lại phải nêu ít nhất một nguồn có trong sổ, và không nguồn nào trong số đó bị phát hiện là không tồn tại hoặc là một công trình khác. Đoạn trích được tìm trong abstract mà AgentDuo tìm được; không thấy cũng không tính là lỗi, vì phần lớn đoạn trích lấy từ thân bài. Nhận định suy ra phải dựa trên các nhận định có thật và không tạo vòng.")],
  ["Một critic trên CLI còn lại", p("Critic đánh dấu nhận định là <em>supported</em>, <em>partly</em> hoặc <em>unsupported</em>, và cho biết đã đọc gì: toàn văn của nguồn nếu mở được, hoặc abstract do AgentDuo cung cấp. Nhận định trích dẫn một công trình không tồn tại thì bị tính là unsupported mà không cần tới critic.")],
])}
${p("Nhận định unsupported được trả lại cho scout đã viết nó một lần, để sửa hoặc rút lại. Nhận định đã rút sẽ bị bỏ khỏi dossier; nhận định không được sửa cũng không bị rút thì vẫn nằm trong dossier nhưng bị gắn cờ.")}`,
    },
    {
      id: "lookups",
      title: "Cách AgentDuo tra cứu nguồn",
      html: `${p("Agent tìm nguồn; AgentDuo kiểm tra nguồn bằng các yêu cầu do chính AgentDuo gửi tới các dịch vụ công khai:")}
${table({
  caption: "Tra cứu nguồn",
  head: ["Định danh", "Nơi tra cứu"],
  rows: [
    ["Id arXiv (hoặc DOI của arXiv)", "API của arXiv, nhiều id trong một yêu cầu, các yêu cầu cách nhau ít nhất ba giây"],
    ["DOI", "Crossref; rồi OpenAlex, khi có khóa của bạn; rồi doi.org, nơi cho biết DOI đó có tồn tại hay không"],
    ["Chỉ có URL", "Tìm theo tiêu đề trên Crossref (rồi trên OpenAlex, khi có khóa của bạn); kết quả chỉ được chấp nhận khi tiêu đề của một bản ghi khớp"],
  ],
})}
${table({
  caption: "Kết quả tra cứu",
  head: ["Trạng thái", "Ý nghĩa"],
  rows: [
    ["verified", "Định danh tồn tại và tiêu đề agent đưa ra khớp với tiêu đề của bản ghi."],
    ["another work", "Định danh tồn tại nhưng trỏ tới một công trình khác."],
    ["not found", "Dịch vụ không có định danh này."],
    ["unchecked", "URL không khớp tiêu đề nào, dịch vụ không kết nối được, DOI mà Crossref không có bản ghi, hoặc việc tra cứu đã bị tắt."],
  ],
})}
${ul([
  "Chỉ định danh hoặc tiêu đề được gửi ra khỏi máy của bạn, với User-Agent là " + c("agentduo/<version>") + " và không kèm thông tin liên hệ. Mỗi yêu cầu hết thời gian chờ sau 10 giây và được thử hai lần.",
  "Nếu không kết nối được tới một dịch vụ, các nguồn cần tra ở dịch vụ đó giữ trạng thái unchecked và AgentDuo cảnh báo một lần; các nguồn này được tra lại một lần nữa trước khi dossier được đưa cho bạn.",
  "AgentDuo chỉ gửi yêu cầu tới OpenAlex khi có khóa API của bạn: thêm " + c("openalex") + " vào " + c("research.sources.resolvers") + " và ghi tên biến môi trường chứa khóa vào " + c("research.sources.openalex_key_env") + ". Bản thân khóa không bao giờ được lưu trong tệp cấu hình.",
  c("research.sources.resolvers: []") + " tắt toàn bộ việc tra cứu: mọi nguồn đều ở trạng thái unchecked.",
])}`,
    },
    {
      id: "ideas",
      title: "Khoảng trống và ý tưởng",
      html: `${steps([
  ["Khoảng trống", p("Từ các nhận định đã khảo sát, PI xác định các khoảng trống nghiên cứu: hạn chế, câu hỏi chưa ai khám phá, mâu thuẫn, đánh giá còn yếu. Một critic tìm cách đóng từng khoảng trống bằng cách tìm công trình đã giải quyết nó, rồi trả lời <em>open</em>, <em>closed</em> hoặc <em>unclear</em>. Khoảng trống unclear được khảo sát thêm một lần.")],
  ["Ý tưởng", p("Các scout đề xuất ý tưởng từ các khoảng trống còn bỏ ngỏ. Mỗi ý tưởng có một giả thuyết mà thí nghiệm có thể bác bỏ, các công trình gần nhất và điểm khác biệt so với các công trình đó. Một critic tìm kiếm để kiểm tra độ mới: ý tưởng đã có bị loại, ý tưởng trùng nhau được gộp, ý tưởng chỉ cải tiến nhỏ được giữ lại nhưng bị gắn cờ. Khi còn ít hơn ba ý tưởng, team chạy thêm một vòng (tổng cộng " + c("research.limits.max_idea_rounds") + " vòng).")],
  ["Xếp hạng", p("Hai critic (trên hai CLI khác nhau nếu team có) xếp hạng các ý tưởng: mỗi critic nhận danh sách theo thứ tự ngược với critic kia, không kèm tên tác giả, và chấm từng ý tưởng theo tiêu chí của brief. AgentDuo sắp xếp ý tưởng theo thứ hạng trung bình. Nếu một cặp ý tưởng nằm gần ngưỡng cắt của danh sách rút gọn mà hai critic xếp ngược nhau, mỗi critic sẽ đọc lý do của critic kia rồi đánh giá lại cặp đó một lần (" + c("research.limits.max_duels") + " cặp); cặp nào hai critic vẫn bất đồng thì giữ nhãn còn tranh chấp.")],
  ["Lựa chọn của bạn", p("Advisor giải thích bảng xếp hạng, rồi một câu hỏi có tiêu đề <em>Ideas</em> liệt kê các ý tưởng đứng đầu (" + c("research.limits.shortlist") + ", tối đa 5), mỗi ý tưởng kèm phần giới thiệu ngắn, cùng lựa chọn <em>None of these</em>. Bạn chọn bao nhiêu cũng được. Nếu bạn tự viết vào câu trả lời, lời đó được tính là một ý tưởng của bạn: độ mới của nó vẫn được kiểm tra và hiển thị, nhưng ý tưởng đó không bao giờ bị loại.")],
])}`,
    },
    {
      id: "plans",
      title: "Kế hoạch, critic và các vòng",
      html: `${p("PI viết một kế hoạch cho mỗi ý tưởng bạn chọn, gồm: giả thuyết và các dự đoán, kết quả nào sẽ ủng hộ và kết quả nào sẽ bác bỏ giả thuyết (cố định trước khi có bất kỳ kết quả nào), các baseline, dữ liệu, metric, ablation, các mối đe dọa đối với tính hợp lệ, các bước thực hiện, ước tính tài nguyên tính toán và rủi ro. Một critic trên CLI còn lại phê bình từng phiên bản, và PI trả lời mọi vấn đề trong phiên bản kế tiếp.")}
${ul([
  "Phiên bản không còn vấn đề nào ở mức chặn (" + c("quality_gates.blocking_severities") + ", mặc định là critical và high) sẽ được <strong>đóng băng</strong>, kèm một digest. Ở giai đoạn 2, thí nghiệm phải bám đúng nguyên văn kế hoạch đó.",
  "Mỗi bản sửa chỉ thay đổi những chỗ mà các vấn đề (và lời của bạn) chỉ ra là sai. Trong mỗi câu trả lời, PI nêu các phần mình đã sửa; nếu bản sửa đụng tới một phần không được câu trả lời nào nêu, AgentDuo từ chối bản sửa đó. Critic được xem các thay đổi chứ không đọc lại toàn bộ kế hoạch, và không nêu vấn đề mới ở những phần giữ nguyên, trừ khi vấn đề đó ở mức critical.",
  "Kế hoạch vẫn bị chặn ở phiên bản cuối cùng (" + c("research.limits.max_plan_rounds") + ", mặc định 3), hoặc có các vấn đề chặn quay lại y nguyên, được xếp là <strong>còn tranh chấp</strong> (contested).",
  c("max_plan_rounds: until_agreed") + " cho phép viết tiếp phiên bản mới cho tới khi critic thông qua một phiên bản, và dừng khi hai phiên bản liên tiếp không làm giảm số vấn đề chặn. Hợp đồng và bài báo cũng có cài đặt này.",
])}
${h3("contested", "Kế hoạch còn tranh chấp")}
${p("Trước khi có dossier, một câu hỏi có tiêu đề <em>Plans</em> hỏi bạn muốn xử lý kế hoạch còn tranh chấp thế nào: <em>One more version</em> (nếu vẫn bị chặn, bạn sẽ được hỏi lại), <em>Until agreed</em>, hoặc <em>Leave contested</em>. Nếu có nhiều kế hoạch như vậy, câu hỏi thứ hai hỏi bạn áp dụng cho những kế hoạch nào. Lời bạn viết thêm được chuyển cho PI cùng với yêu cầu viết phiên bản tiếp theo.")}
${h3("dropped", "Bỏ kế hoạch")}
${p("Muốn ngừng lập kế hoạch cho một số ý tưởng, hãy nói với advisor (“bỏ I4, chỉ làm tiếp I6”). Advisor không bao giờ tự bỏ kế hoạch: một câu hỏi có tiêu đề <em>Drop plans</em> nêu trạng thái của từng kế hoạch và những kế hoạch được giữ lại, rồi hỏi bạn chọn <em>Drop them</em> hay <em>Keep planning</em>. Nếu chọn <em>Drop them</em>, các kế hoạch bạn nêu dừng ngay, kể cả lời gọi đang chạy cho các kế hoạch đó. Kế hoạch đã bỏ không được lập tiếp, vẫn nằm trong dossier ở trạng thái lúc bị bỏ, và không được chuyển sang thí nghiệm nào. Kế hoạch đã đóng băng thì không bỏ được.")}`,
    },
    {
      id: "dossier",
      title: "Dossier, REPORT.md và câu trả lời cuối",
      html: `${p("Khi mọi kế hoạch đều đã đóng băng, còn tranh chấp hoặc đã bị bỏ, advisor tóm tắt dossier: những gì đã tìm được và tin được đến mức nào, có ghi id của sổ, rồi đến từng kế hoạch đã đóng băng. Một câu hỏi có tiêu đề <em>Dossier</em> đưa ra các con số (số nguồn đã xác minh, số nhận định có căn cứ, bao nhiêu nhận định được đối chiếu với toàn văn và bao nhiêu chỉ với abstract) và đề nghị bạn chọn <em>Sign</em> hoặc <em>Ask for changes</em>. Khi bạn ký, dossier được ghi vào thư mục của bạn:")}
${table({
  caption: "Các tệp của dossier, trong research/<slug>/",
  head: ["Tệp", "Nội dung"],
  rows: [
    [c("README.md"), "Bản tóm tắt của advisor, kết quả cuối cùng, bảng những gì đã được kiểm tra và kiểm tra đến đâu, và ai đã làm gì: thành viên của từng giai đoạn cùng CLI và model của họ, mọi mục được đánh giá trên CLI của chính tác giả, và các quyết định của bạn kèm ngày."],
    [c("brief.md"), "Brief đã được duyệt."],
    [c("survey.md"), "Bản khảo sát theo chủ đề; câu nào cũng có dấu tham chiếu " + c("[C…]") + " và " + c("[S…]") + "."],
    [c("gaps.md"), "Các khoảng trống, kể cả những khoảng trống đã đóng, kèm công trình đã đóng chúng."],
    [c("ideas.md"), "Bảng xếp hạng, những chỗ các critic đánh giá khác nhau, và các ý tưởng bị loại kèm lý do loại từng ý tưởng."],
    [c("plans/<idea>.md"), "Từng kế hoạch (đã đóng băng, còn tranh chấp hoặc đã bỏ), kèm bản phê bình và các vấn đề còn mở."],
    [c("sources.md") + ", " + c("sources.json") + ", " + c("claims.json"), "Hai cuốn sổ."],
    [c("REPORT.md"), "Báo cáo về toàn bộ lượt chạy, viết sau khi bạn ký."],
  ],
})}
${p("Thư mục là " + c("research/<slug>/") + ", đặt tên theo brief; nếu thư mục này đã tồn tại thì dùng " + c("<slug>-2") + ", và cứ tăng dần như vậy.")}
${h3("report", "Báo cáo và câu trả lời cuối")}
${p("Sau khi bạn ký, advisor viết báo cáo về toàn bộ lượt chạy dựa trên bản ghi của AgentDuo: các giai đoạn và thời gian của từng giai đoạn, mọi job và kết quả của từng job, những gì thất bại và tốn bao nhiêu, các quyết định của bạn, các sổ, các ý tưởng và kế hoạch, và mức sử dụng của từng thành viên. Advisor không thêm nhận định nào của riêng mình. AgentDuo nối thêm các bảng số liệu của mình rồi ghi kết quả thành " + c("REPORT.md") + " bên cạnh dossier. Nếu advisor không viết được báo cáo, " + c("REPORT.md") + " chỉ chứa các con số và ghi rõ điều đó.")}
${p("Sau đó, chat khép lại giai đoạn 1 bằng câu trả lời cuối cùng của advisor: bản tóm tắt dossier đã ký (những gì đã tìm được và tin được đến mức nào, rồi từng kế hoạch đã đóng băng: ý tưởng, kế hoạch làm gì, dữ liệu dùng và nguồn gốc dữ liệu, các baseline và metric), kèm liên kết tới dossier và tới " + c("REPORT.md") + ". Nếu có kế hoạch đã đóng băng, bước tiếp theo là cổng sang thí nghiệm.")}`,
    },
    {
      id: "later-phases",
      title: "Giai đoạn 2 và 3",
      html: `${p("<strong>Thí nghiệm.</strong> Với mỗi kế hoạch bạn cho qua cổng, PI viết một hợp đồng, cố định trước khi có bất kỳ dòng code nào: những phép so sánh của brief mà hợp đồng giải quyết, các metric và cách tính, các tập dữ liệu cùng tập dev và tập test, các baseline, các seed, mức cải thiện nhỏ nhất được tính, các quy tắc để ủng hộ hoặc bác bỏ giả thuyết, và một evaluator mà AgentDuo kiểm tra rồi đóng băng. Engineer chỉ phát triển phương pháp trên tập dev; phiên bản được chọn sẽ được xác nhận trên tập test, chạy từ một bản sao code đã lưu. Bạn duyệt thiết lập chạy và các batch chạy trên tập test, dù chạy trên máy này hay ở nơi khác; AgentDuo tự tính kết luận theo quy tắc của hợp đồng: supported, refuted hoặc inconclusive. " + link("docs/research-experiments", "Thí nghiệm") + ".")}
${p("<strong>Bài báo.</strong> Sau cổng thứ hai, advisor viết một thiết lập bài báo để bạn duyệt (venue, template, ngôn ngữ, số trang, ẩn danh hay không). PI viết các phần của bài bằng LaTeX; AgentDuo dựng danh mục tài liệu tham khảo từ sổ nguồn, lấy các con số từ các lượt chạy, và từ chối bản nháp nào trích dẫn nguồn không có trong sổ hoặc gõ tay một con số. Một critic trên CLI còn lại review từng phiên bản, và bản sửa chỉ được giữ khi điểm tăng. Nếu team có reviewer và thiết lập bài báo nêu một venue, những người đọc bên ngoài sẽ review bài báo theo cách một hội nghị vẫn làm. " + link("docs/research-paper", "Bài báo và review") + ".")}
${p("Kể từ cổng sang thí nghiệm, " + link("docs/research-autopilot", "autopilot") + " có thể trả lời thay bạn các câu hỏi của hai giai đoạn này và chạy các batch trên máy chủ qua SSH.")}`,
    },
    {
      id: "continue-undo",
      title: "Tiếp tục và hoàn tác",
      html: `${h3("continue", "/research continue")}
${p(c("/research continue") + " tiếp tục lượt chạy research gần nhất của cuộc trò chuyện này; " + c("/research continue <run id>") + " chỉ định một lượt chạy khác. Giống " + c("/resume") + ", lệnh này nâng giới hạn ngân sách mà lượt chạy đã chạm tới.")}
${ul([
  "Lượt chạy chưa kết thúc thì chỉ đơn giản là chạy tiếp.",
  "Lượt chạy đã dừng ở một cổng sẽ hỏi lại cổng đó: cổng sang thí nghiệm sau dossier, cổng sang bài báo sau thí nghiệm, hoặc cổng sang một bài báo mới sau khi đã viết xong một bài.",
  "Lượt chạy đã ký mà còn kế hoạch tranh chấp sẽ hỏi lại <em>Plans</em> trước. AgentDuo ghi các kế hoạch đã sửa vào dossier trong thư mục của bạn (tệp nào bạn đã sửa kể từ đó thì được giữ nguyên như bạn sửa, kèm một cảnh báo), cập nhật các con số trong " + c("REPORT.md") + ", rồi hỏi cổng khi có kế hoạch được đóng băng.",
  "Các thí nghiệm đã kết thúc với hợp đồng còn tranh chấp, hoặc dừng ở giới hạn vòng sửa, cũng được hỏi lại theo cách tương tự (" + link("docs/research-experiments", "Thí nghiệm") + ").",
  "Lượt chạy đã bị hủy (abort) thì không chạy tiếp được.",
])}
${h3("undo", "/research undo")}
${p(c("/research undo") + " gỡ dossier mà lượt chạy gần nhất đã ghi vào thư mục này; " + c("/research undo <run id>") + " chỉ định lượt chạy. Lệnh chỉ thực hiện được khi mọi tệp lượt chạy đã ghi, kể cả " + c("REPORT.md") + ", vẫn nguyên như lúc ghi; nếu không, lệnh từ chối và nêu tên các tệp đã bị thay đổi. Các thư mục do dossier tạo ra sẽ bị xóa khi đã trống; thư mục thí nghiệm (code và các lượt chạy) vẫn được giữ lại. Lệnh không chạy khi chat đang có việc.")}`,
    },
    {
      id: "stops",
      title: "Khi lượt chạy dừng",
      html: `${table({
  caption: "Lý do lượt chạy research dừng và cách tiếp tục",
  head: ["Sự việc", "Bạn thấy gì", "Cách tiếp tục"],
  rows: [
    ["Một job thất bại hai lần", "Lượt chạy ngừng khởi động việc mới. Trước hết, advisor cho bạn biết việc gì thất bại và bạn có thể làm gì; dòng của job hiển thị trạng thái thất bại.", c("/resume") + " chạy lại job đó; " + c("/research abort") + " kết thúc lượt chạy"],
    ["Không scout nào tìm kiếm được", "Advisor cho biết đã thấy gì ở từng CLI; lượt chạy chờ.", "Cho phép tìm kiếm web trong cài đặt của CLI, rồi chạy " + c("/resume")],
    ["Chạm giới hạn ngân sách", "Một cảnh báo nêu tên giới hạn đó (" + c("limits.max_run_tokens") + ", " + c("max_run_cost_usd") + ", " + c("max_run_agent_calls") + ", " + c("max_run_minutes") + "; mặc định không đặt giới hạn nào).", c("/resume") + " nâng từng giới hạn đã chạm lên mức: phần đã dùng cộng thêm một lần mức đã cấu hình"],
    ["Esc", "Các lời gọi tới thành viên dừng; lượt chạy dừng lại.", c("/resume") + ", hoặc " + c("/resume <message>") + " nếu muốn nhắn advisor trước"],
    ["Một câu hỏi bạn đã hoãn", "Lượt chạy chờ bạn trả lời.", c("/resume") + " hỏi lại câu đó"],
  ],
})}
${p("Kết quả của job chỉ được đưa vào lượt chạy khi job thành công, nên chạy lại một job không bao giờ ghi trùng thứ gì. Khi bạn mở lại cuộc trò chuyện, lượt chạy đang chờ hoặc đang dừng sẽ được nhắc tên, kèm gợi ý dùng " + c("/resume") + ".")}`,
    },
    {
      id: "config",
      title: "Cấu hình",
      html: `${p("Team và các giới hạn của team nằm dưới khóa " + c("research:") + " trong " + c("config.yaml") + ". Ví dụ đầy đủ:")}
${ex("config/research.yaml", { label: ".agentduo/config.yaml" })}
${h3("members-config", "research.members")}
${p("Mỗi mục ứng với một vai trò, hoặc một nhóm thành viên cùng vai trò. " + c("research.members") + " là một danh sách, nên tệp cấu hình nào đặt khóa này sẽ thay thế toàn bộ danh sách trước đó: hãy liệt kê đủ mọi thành viên.")}
${table({
  caption: "Các khóa của một mục research.members",
  head: ["Khóa", "Giá trị"],
  rows: [
    [c("role"), c("advisor") + ", " + c("pi") + ", " + c("scout") + ", " + c("critic") + ", " + c("engineer") + " hoặc " + c("reviewer")],
    [c("level"), "Một cấp bậc trong " + c("team.levels") + " (mặc định " + c("junior") + ", " + c("mid") + ", " + c("senior") + "); thành viên không đặt model hay effort riêng sẽ dùng model và effort của cấp bậc đó"],
    [c("cli"), c("claude") + " hoặc " + c("codex")],
    [c("count"), "Tạo nhiều thành viên từ mục này: " + c("scout-1") + ", " + c("scout-2") + "…"],
    [c("name"), "Tên riêng (chữ thường, chữ số, " + c("-") + " và " + c("_") + "); khi có tên thì " + c("count") + " là 1"],
    [c("model") + ", " + c("effort") + ", " + c("args"), "Các thiết lập mà lời gọi của thành viên này dùng trên CLI của nó; " + c("effort") + " phải là mức mà CLI đó chấp nhận"],
  ],
})}
${p("Team cần đúng một advisor và một PI, cùng ít nhất một scout và một critic; nếu không, " + c("/research") + " sẽ không bắt đầu và cho biết lý do. Danh tính của mỗi vai trò, tức đoạn văn bản cho thành viên biết mình là ai, nằm ở " + c(".agentduo/research/roles/<role>/IDENTITY.md") + " trong dự án; nếu không có thì ở " + c("research/roles/<role>/IDENTITY.md") + " cạnh " + c("config.yaml") + " của người dùng; nếu vẫn không có thì AgentDuo dùng bản có sẵn của mình.")}
${h3("limits-config", "Giới hạn và nguồn")}
${table({
  caption: "Các khóa research cho giai đoạn 1",
  head: ["Khóa", "Mặc định", "Trong Settings", "Tác dụng"],
  rows: [
    [c("research.max_parallel"), "3", "Calls at once", "Số lời gọi thành viên chạy cùng lúc; lượt trả lời của advisor không tính, vì bạn vẫn chờ các lượt đó"],
    [c("research.limits.max_topics"), "5", "Survey topics", "Số chủ đề tối đa mà PI được chia việc khảo sát ra"],
    [c("research.limits.max_ideas"), "12", "Ideas per round", "Số ý tưởng yêu cầu trong một vòng, chia cho các scout"],
    [c("research.limits.shortlist"), "5", "Ideas you choose from", "Số ý tưởng đã xếp hạng đưa ra để bạn chọn, từ 1 đến 5"],
    [c("research.limits.max_idea_rounds"), "2", "Idea rounds", "Số vòng đề xuất ý tưởng, tính cả vòng đầu"],
    [c("research.limits.max_plan_rounds"), "3", "Plan versions", "Số phiên bản của một kế hoạch, tính cả bản đầu; hoặc " + c("until_agreed")],
    [c("research.limits.max_duels"), "2", "Close pairs judged again", "Số cặp còn tranh chấp gần ngưỡng cắt của danh sách rút gọn được đánh giá lại một lần; đặt 0 thì không đánh giá lại cặp nào"],
    [c("research.sources.resolvers"), c("[arxiv, crossref]"), "Source lookups", "Các dịch vụ AgentDuo dùng để tra cứu nguồn: " + c("arxiv") + ", " + c("crossref") + ", " + c("openalex") + "; " + c("[]") + " để không dùng dịch vụ nào"],
    [c("research.sources.openalex_key_env"), c("null"), "OpenAlex key variable", "Tên biến môi trường chứa khóa OpenAlex của bạn"],
  ],
})}
${p("Các khóa cho giai đoạn 2 và 3 (" + c("max_contract_rounds") + ", " + c("max_fix_rounds") + ", " + c("dev_patience") + ", " + c("max_parallel_runs") + ", " + c("max_compute_hours") + ", " + c("max_paper_rounds") + ") được mô tả ở trang " + link("docs/research-experiments", "Thí nghiệm") + " và " + link("docs/research-paper", "Bài báo và review") + ". Ngân sách của lượt chạy do các khóa chung " + c("limits.max_run_*") + " quy định (" + link("docs/config-reference#limits", "tham chiếu cấu hình") + ").")}
${h3("when-applies", "Khi nào thay đổi có hiệu lực")}
${ul([
  "Lượt chạy research giữ nguyên cấu hình và danh tính có từ lúc bắt đầu, kể cả khi bạn tiếp tục lượt chạy đó: mọi khóa " + c("research.*") + " chỉ áp dụng cho các lượt chạy bắt đầu sau khi thay đổi.",
  "Có một ngoại lệ: model, effort và args của thành viên theo cấu hình đang có hiệu lực, bắt đầu từ lời gọi tiếp theo của thành viên đó, kể cả trong lượt chạy đang chạy hoặc vừa được tiếp tục. Chat sẽ cho biết thành viên nào đã thay đổi.",
  "Ai giữ vai trò nào, chạy trên CLI nào và có bao nhiêu thành viên thì giữ nguyên như lúc lượt chạy bắt đầu; thay đổi các mục này chỉ áp dụng cho lượt chạy mới.",
])}
${p("Với các khóa còn lại, xem " + link("docs/configuration#when-it-applies", "Khi nào thay đổi có hiệu lực") + ".")}
${h3("settings", "Trong ứng dụng desktop")}
${p("Settings → Configuration → <em>Research</em> cho phép đặt toàn bộ cấu hình trên, áp dụng cho <em>All projects</em>, <em>This project</em> hoặc <em>Until app closes</em> (mục <em>Apply changes to</em> ở trên cùng). Trang này có các thẻ Calls, Rounds, Experiments, Paper và Sources; mỗi vòng lặp do critic quyết định điểm kết thúc đều có ô <em>Until agreed</em>.")}
${p("Danh sách <strong>Members</strong> trong trang này dùng để sửa " + c("research.members") + ": mỗi mục một dòng, gồm vai trò, <em>CLI</em>, <em>Level</em>, <em>Model</em> và <em>Effort</em> (dòng nào không đặt thì lấy theo level), <em>How many</em> cho scout, critic, engineer và reviewer, và <em>Name</em>. Danh sách được kiểm tra ngay khi bạn sửa, và <em>Save members</em> lưu toàn bộ danh sách, cho mọi dự án hoặc cho dự án này; session không giữ danh sách riêng. <em>Reset</em> gỡ danh sách khỏi tệp đó.")}`,
    },
    {
      id: "files",
      title: "Nơi lưu lượt chạy và dossier",
      html: `${table({
  caption: "Các tệp research",
  head: ["Thành phần", "Vị trí"],
  rows: [
    ["Một lượt chạy research", c(".agentduo/runs/research/<run id>/") + " (trong " + c("paths.runs_dir") + "): " + c("state.json") + ", lưu lại sau mỗi thay đổi; " + c("config.json") + " và " + c("identities.json") + ", cấu hình và danh tính lúc lượt chạy bắt đầu; " + c("logs/") + ", mọi lời gọi tới thành viên; bản sao các tệp bạn đính kèm; " + c("dossier/") + ", dossier ở trạng thái hiện tại"],
    ["Dossier đã ký", c("research/<slug>/") + " trong thư mục của bạn, cùng " + c("REPORT.md")],
    ["Danh tính do bạn tự viết", c(".agentduo/research/roles/<role>/IDENTITY.md") + ", hoặc " + c("research/roles/<role>/IDENTITY.md") + " cạnh " + c("config.yaml") + " của người dùng"],
  ],
})}
${p("Lượt chạy research được lưu tách khỏi lượt chạy pipeline và không cần repository Git. Thư mục runs được mô tả ở trang " + link("docs/data-diagnostics#runs-dir", "Dữ liệu và chẩn đoán") + ".")}`,
    },
  ],
  related: ["docs/research-experiments", "docs/research-paper", "docs/research-autopilot", "docs/team", "docs/configuration#when-it-applies", "docs/data-diagnostics#runs-dir"],
});
