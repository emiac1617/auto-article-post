const { publishArticle } = require('./src/publisher_network');

const articles = {
  'activoblog.com': [
    {
      title: "The Impact of 5G on Remote Work",
      content_html: "<p>The rollout of 5G networks is changing the way we work. With ultra-fast speeds and low latency, remote employees can now participate in high-definition video conferences without lag.</p><p>Furthermore, 5G enables smoother collaboration on cloud-based platforms, making the physical location of an employee less relevant than ever before.</p>"
    },
    {
      title: "Why Personal Branding is Important in 2026",
      content_html: "<p>In an increasingly digital world, your personal brand is your resume. It is what people find when they search your name online.</p><p>A strong personal brand can open doors to new career opportunities, speaking engagements, and networking with industry leaders.</p>"
    },
    {
      title: "The Rise of Micro-Investments",
      content_html: "<p>Gone are the days when you needed thousands of dollars to start investing. Micro-investment apps have democratized the stock market.</p><p>By allowing users to invest spare change or buy fractional shares, these platforms are helping a new generation build wealth slowly but steadily.</p>"
    }
  ],
  'blog-gold.com': [
    {
      title: "Top 5 Hiking Trails in Europe",
      content_html: "<p>Europe offers some of the most breathtaking hiking trails in the world. From the rugged peaks of the Alps to the scenic coastal paths of the Mediterranean, there is something for everyone.</p><p>Whether you are a beginner looking for a day hike or an experienced trekker seeking a multi-day adventure, Europe's diverse landscapes will not disappoint.</p>"
    },
    {
      title: "How to Start an Indoor Garden",
      content_html: "<p>Starting an indoor garden is a great way to bring nature into your home. Not only do plants improve aesthetics, but they also purify the air.</p><p>Begin with low-maintenance plants like succulents or snake plants. Ensure they get the right amount of light and water, and soon you will have a thriving indoor oasis.</p>"
    },
    {
      title: "Mastering the Art of Sourdough Baking",
      content_html: "<p>Sourdough baking is both a science and an art. It requires patience, precision, and a good understanding of fermentation.</p><p>The key to a perfect loaf lies in maintaining a healthy starter and mastering the folding techniques. The effort is worth it when you slice into that fresh, crusty bread.</p>"
    }
  ],
  'aboutyoublog.com': [
    {
      title: "The Psychology Behind Procrastination",
      content_html: "<p>Procrastination is rarely just an issue of time management. Often, it is a response to negative emotions associated with a task, such as anxiety or fear of failure.</p><p>Understanding the root cause of your procrastination is the first step toward overcoming it and developing healthier productivity habits.</p>"
    },
    {
      title: "Understanding Sleep Cycles for Better Rest",
      content_html: "<p>Sleep is not a uniform state; it consists of multiple cycles, each playing a vital role in physical and mental restoration.</p><p>By aligning your waking time with the end of a sleep cycle, you can avoid that groggy feeling and wake up refreshed and energized.</p>"
    },
    {
      title: "How to Build a Capsule Wardrobe",
      content_html: "<p>A capsule wardrobe consists of a few essential, versatile clothing items that can be mixed and matched to create numerous outfits.</p><p>This minimalist approach not only saves time and money but also reduces decision fatigue and promotes more sustainable fashion choices.</p>"
    }
  ]
};

async function runTests() {
  console.log("🚀 Starting Bulk Publishing Test (9 Articles)...");
  
  for (const domain of Object.keys(articles)) {
    console.log(`\n================================`);
    console.log(`📡 Target Domain: ${domain}`);
    console.log(`================================`);
    
    for (let i = 0; i < articles[domain].length; i++) {
        const article = articles[domain][i];
        console.log(`[${i+1}/3] Posting: ${article.title}...`);
        
        try {
           const finalUrl = await publishArticle(domain, article.title, article.content_html);
           console.log(`✅ Success! ${finalUrl}\n`);
           
           // Human pause between articles on same site (15s to 30s)
           if (i < 2) {
               const waitTime = Math.floor(Math.random() * 15000) + 15000;
               console.log(`⏳ Waiting ${(waitTime/1000).toFixed(1)}s before next post on this site...`);
               await new Promise(r => setTimeout(r, waitTime));
           }
        } catch(e) {
           console.log(`❌ Error posting "${article.title}" to ${domain}:`, e.message);
        }
    }
    
    // Additional domain-switch delay
    console.log(`⏳ Domain switch delay (10-20s)...`);
    await new Promise(r => setTimeout(r, Math.floor(Math.random() * 10000) + 10000));
  }
  
  console.log("🎉 All automated tests complete!");
}

runTests();
