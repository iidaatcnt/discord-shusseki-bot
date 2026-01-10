require('dotenv').config();
const { Client, GatewayIntentBits, ActionRowBuilder, ButtonBuilder, ButtonStyle, Events } = require('discord.js');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
    ],
});

// 出席データの簡易保存用（本来はデータベースを使います）
const attendanceData = new Map();

client.once(Events.ClientReady, c => {
    console.log(`Ready! Logged in as ${c.user.tag}`);
    console.log('ボットが起動しました。サーバーで !setup を入力して出席ボタンを表示させてください。');
});

client.on(Events.MessageCreate, async message => {
    if (message.author.bot) return;

    // ボタンを設置するためのコマンド
    if (message.content === '!setup') {
        const row = new ActionRowBuilder()
            .addComponents(
                new ButtonBuilder()
                    .setCustomId('attendance_btn')
                    .setLabel('📥 出席を記録する')
                    .setStyle(ButtonStyle.Primary),
            );

        await message.channel.send({
            content: '🏠 **プログラミング教室 出席管理**\nレッスンに来たら下のボタンを押してね！',
            components: [row],
        });
    }
});

client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isButton()) return;

    if (interaction.customId === 'attendance_btn') {
        const userId = interaction.user.id;
        const now = new Date();
        const dateStr = now.toLocaleDateString('ja-JP');

        // 出席記録の処理
        if (!attendanceData.has(userId)) {
            attendanceData.set(userId, { count: 0, lastDate: '' });
        }

        const userRecord = attendanceData.get(userId);

        if (userRecord.lastDate === dateStr) {
            return interaction.reply({ content: '今日はすでに出席済みだよ！また次回頑張ろう！', ephemeral: true });
        }

        userRecord.count += 1;
        userRecord.lastDate = dateStr;

        await interaction.reply({
            content: `🎉 **${interaction.user.username}** くん、出席完了！\n🔥 通算出席回数: **${userRecord.count}回**\n今日もプログラミングを楽しもう！`,
            ephemeral: false // みんなに見えるようにする
        });
    }
});

client.login(process.env.DISCORD_TOKEN);
